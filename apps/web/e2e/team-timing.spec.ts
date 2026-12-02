import { expect, test } from "./a11y.ts";

test("the Team page shows task timing in its Timing tab", async ({ page }) => {
  await page.goto("/team");
  await page.getByRole("tab", { name: "Timing" }).click();
  await expect(page).toHaveURL(/\/team\?tab=timing$/);
  await expect(page.getByTestId("kpi-table")).toBeVisible();
  await expect(page.getByTestId("corrections-card")).toBeVisible();
  await expect(page.getByRole("button", { name: "Nudge all behind" })).toHaveCount(0);
});

test("the old task timing address opens the Timing tab", async ({ page }) => {
  await page.goto("/kpi");
  await expect(page).toHaveURL(/\/team\?tab=timing$/);
  await expect(page.getByRole("tab", { name: "Timing", selected: true })).toBeVisible();
});
