import { expect, test } from "./a11y.ts";

test("the checklist hides for good through the personal settings", async ({ page }) => {
  await page.goto("/?scene=new");
  const checklist = page.getByRole("region", { name: "Getting started" });
  await expect(checklist).toContainText("2 of 6");
  await page.getByRole("button", { name: "Hide the checklist" }).click();
  await expect(checklist).toBeHidden();
  await expect(page.getByRole("heading", { name: /^Welcome to Parfocal/ })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(checklist).toHaveCount(0);
});

test("an unfinished step opens the guided review of the sample", async ({ page }) => {
  await page.goto("/?scene=new");
  await page
    .getByRole("region", { name: "Getting started" })
    .getByRole("button", { name: "Review one slide in guided review" })
    .click();
  await expect(page).toHaveURL(/\/tasks\/sample\/guided|mode=guided/);
});
