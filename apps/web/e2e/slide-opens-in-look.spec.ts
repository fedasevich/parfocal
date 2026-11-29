import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a3 = "00000000-0000-4000-8005-000000000003";

test.use({ viewport: { width: 1440, height: 900 } });

test("a slide opened from the project Slides tab opens in Look with its rail", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page.locator(`[data-testid=slide-link][href$="${a3}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${p07}/slides/${a3}(\\?|$)`));

  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  await expect(stage).toHaveAttribute("data-workspace", "look");

  const choices = page.getByTestId("mode-switch").getByRole("radio");
  await expect(choices).toHaveText(["Look", "Annotate"]);
  await expect(choices.filter({ hasText: "Look" })).toBeChecked();

  const tools = page.locator("button[data-tool]");
  await expect(tools.first()).toBeVisible();
  const names = await tools.evaluateAll((all) => all.map((tool) => tool.dataset["tool"]));
  expect(names).toEqual(expect.arrayContaining(["select", "hand", "ruler", "comment"]));
  expect(names).not.toContain("poly");
  expect(names).not.toContain("rect");
});

test("Run a model is on the Objects tab of Look for a project owner", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a3}?as=DH`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-workspace", "look", { timeout: 20_000 });
  await page
    .getByTestId("stage-inspector")
    .getByRole("tab", { name: /^Objects/ })
    .click();
  await expect(page.getByTestId("start-run")).toBeVisible();
  await expect(page.getByTestId("start-run-find")).toBeEnabled();
});

test("Annotate stays one deliberate switch away from Look", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a3}`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-workspace", "look", { timeout: 20_000 });
  await page.getByTestId("mode-switch").getByRole("radio", { name: "Annotate" }).click();
  await expect(stage).toHaveAttribute("data-workspace", "annotate");
  await expect(page.locator("button[data-tool=poly]")).toBeVisible();
});

test("an address that says annotate still opens Annotate", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a3}?mode=annotate`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-workspace", "annotate", {
    timeout: 20_000,
  });
});
