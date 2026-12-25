import { expect, type Page, test } from "./a11y.ts";
import { chooseFromSlideMenu } from "./row-menus.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";

const goInApp = (page: Page, url: string) =>
  page.evaluate((target) => {
    window.history.pushState({}, "", target);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, url);

test("a slide inside a folder is renamed from its row menu and the new name shows in a task", async ({
  page,
}) => {
  const sent: { method: string; body: unknown }[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH" && /\/api\/slides\/[^/]+$/.test(request.url())) {
      sent.push({ method: request.method(), body: request.postDataJSON() });
    }
  });
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const filed = page.locator('[data-testid="slide-row"][data-filed="true"]').filter({
    hasText: "S26-04812_A2",
  });
  await expect(filed).toBeVisible();
  await chooseFromSlideMenu(filed, "Edit");
  const dialog = page.getByRole("dialog", { name: "Edit slide" });
  await expect(dialog).toContainText("Folder S26-04812");
  await dialog.getByLabel("Label").fill("A1");
  await dialog.getByRole("button", { name: "Save slide" }).click();
  await expect(dialog).toContainText("Another slide is already labelled A1.");
  expect(sent).toEqual([]);
  await dialog.getByLabel("Label").fill("A2-renamed");
  await dialog.getByLabel("Stain").fill("PAS");
  await dialog.getByRole("button", { name: "Save slide" }).click();
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual([{ method: "PATCH", body: { label: "A2-renamed", stain: "PAS" } }]);

  const renamed = page.getByTestId("slide-row").filter({ hasText: "A2-renamed · PAS" });
  await expect(renamed).toHaveCount(1);
  await expect(renamed).toHaveAttribute("data-filed", "true");

  await goInApp(page, `/tasks/${rt14}/edit`);
  await expect(page.getByTestId("task-edit-slide").filter({ hasText: "A2-renamed" })).toBeVisible();
});

test("every slide in the folder editor can be deleted from its row", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  await expect(page.getByTestId("slide-row").first()).toBeVisible();
  await page.getByTestId("folder-row-menu").first().click();
  await page.getByRole("menuitem", { name: "Edit slides" }).click();
  const editor = page.getByRole("dialog", { name: "Edit slides" });
  await expect(editor.getByTestId("slide-edit-row")).toHaveCount(3);
  const bins = editor.getByRole("button", { name: /^Delete slide / });
  const labels = await bins.evaluateAll((all) => all.map((bin) => bin.getAttribute("aria-label")));
  expect(new Set(labels).size).toBe(3);
  await editor.getByRole("button", { name: "Delete slide A3" }).click();
  await expect(page.getByRole("dialog", { name: /^Delete slide A3/ })).toBeVisible();
});
