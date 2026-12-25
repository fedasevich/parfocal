import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 800 } });
test.describe.configure({ timeout: 90_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const current = async (page: Page) => (await panel(page).getAttribute("data-current")) ?? "";

test("J and Shift+J step through the objects of the list in Review", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await expect(panel(page)).toHaveAttribute("data-current", "");

  await page.keyboard.press("j");
  await expect(panel(page)).not.toHaveAttribute("data-current", "");
  const first = await current(page);
  await page.keyboard.press("j");
  await expect(panel(page)).not.toHaveAttribute("data-current", first);
  const second = await current(page);
  expect(second).not.toBe("");

  await page.keyboard.press("Shift+J");
  await expect(panel(page)).toHaveAttribute("data-current", first);
  await page.keyboard.press("j");
  await expect(panel(page)).toHaveAttribute("data-current", second);
  await page.keyboard.press("x");
  const row = panel(page).locator("[data-list-item]").filter({ hasText: second }).first();
  await expect(row).toContainText("disagree");
  await expect(page).toHaveURL(/mode=review/);
});
