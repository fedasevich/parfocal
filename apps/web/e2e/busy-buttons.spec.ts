import { expect, type Page, test } from "./a11y.ts";
import { chooseFromFirstFolderMenu } from "./row-menus.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

test.use({ viewport: { width: 1440, height: 900 } });

async function delayWrites(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const method = input instanceof Request ? input.method : (init?.method ?? "GET");
      if (method.toUpperCase() !== "GET") await new Promise((resolve) => setTimeout(resolve, 1200));
      return real(input, init);
    };
  });
}

test("Submit shows a spinner and blocks a second press until the answer comes", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await delayWrites(page);
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 60_000,
  });
  const grid = page.getByTestId("stage-cells-grid");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();
  await expect(page.getByText("3 cells marked agree")).toBeVisible();
  const submit = page.getByTestId("top-submit");
  await expect(submit).toBeEnabled({ timeout: 15_000 });
  await submit.click();
  const confirmDialog = page.getByTestId("submit-dialog");
  await expect(confirmDialog).toBeVisible();
  const confirm = confirmDialog.getByTestId("dialog-submit");
  const submits: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && /submi/.test(new URL(request.url()).pathname)) {
      submits.push(request.url());
    }
  });
  await confirm.click();
  await expect(confirm).toHaveAttribute("aria-busy", "true");
  await expect(confirm.locator('[data-slot="button-spinner"]')).toBeVisible();
  await confirm.click({ force: true });
  await expect(page.getByRole("dialog", { name: /submitted/ })).toBeVisible({ timeout: 15_000 });
  expect(submits).toHaveLength(1);
});

test("a dialog Save and a Delete show a spinner while the request runs", async ({ page }) => {
  await delayWrites(page);
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  await chooseFromFirstFolderMenu(page, "Edit slides");
  const edit = page.getByRole("dialog", { name: "Edit slides" });
  await edit.getByLabel("Label of slide 1").fill("A1-busy");
  const save = edit.getByRole("button", { name: "Save slides" });
  await save.click();
  await expect(save).toHaveAttribute("aria-busy", "true");
  await expect(edit).toBeHidden({ timeout: 15_000 });

  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  await page
    .getByTestId("project-settings")
    .getByRole("button", { name: "Delete project" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Delete P07?" });
  await dialog.getByRole("textbox").fill("Sentinel node AI evaluation");
  const remove = dialog.getByRole("button", { name: "Delete project" });
  await remove.click();
  await expect(remove).toHaveAttribute("aria-busy", "true");
  await expect(dialog).toHaveCount(0, { timeout: 15_000 });
});
