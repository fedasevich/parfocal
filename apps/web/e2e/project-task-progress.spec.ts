import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a task with one reviewer shows their name and progress", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByRole("row").filter({ hasText: "AT-21" });
  await expect(row).toContainText("Simona", { timeout: 30_000 });
  await expect(row).toContainText("1 of 2");
  await expect(row).not.toContainText("1 reviewer");
});
