import { expect, test } from "./a11y.ts";

const foldKey = "parfocal.device-finished-fold";

test("finished rows are not in the page while the section is folded", async ({ page }) => {
  await page.addInitScript((key) => window.localStorage.setItem(key, "closed"), foldKey);
  await page.goto("/my-work?tab=review");
  await expect(page.getByRole("button", { name: /^Finished/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Finished tasks" })).toHaveCount(0);
  await expect(page.getByText("Margin check, batch 6")).toHaveCount(0);
});

test("finished rows are task cards with a colour bar and a status badge", async ({ page }) => {
  await page.addInitScript((key) => window.localStorage.setItem(key, "open"), foldKey);
  await page.goto("/my-work?tab=review");
  const rows = page.getByRole("list", { name: "Finished tasks" }).locator("[data-task-card]");
  await expect(rows).toHaveCount(5);
  for (let index = 0; index < 5; index += 1) {
    const row = rows.nth(index);
    await expect(row.locator("[data-task-bar]")).toBeVisible();
    await expect(row.locator("[data-tone]")).toHaveText(/Signed off|Submitted/);
  }
  const openCard = page
    .getByRole("list", { name: "Your tasks" })
    .locator("[data-task-card]")
    .first();
  await expect(openCard.locator("[data-task-bar]")).toBeVisible();
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(rows).toHaveCount(7);
});

test("a reviewer's finished row does not open the evaluation page", async ({ page }) => {
  await page.addInitScript((key) => window.localStorage.setItem(key, "open"), foldKey);
  await page.goto("/my-work?tab=review");
  await page.getByRole("button", { name: /Node triage, week 47/ }).click();
  await expect(page).not.toHaveURL(/\/evaluation/);
  await expect(page).toHaveURL(/\/(tasks\/[^/]+\/submitted|projects\/[^/]+\/slides\/)/);
});
