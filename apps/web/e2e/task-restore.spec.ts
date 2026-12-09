import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a project owner restores a withdrawn task from its menu", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH&issue=withdrawn`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  const restore = page.getByRole("menuitem", { name: "Restore task" });
  await expect(restore).toBeVisible();
  const request = page.waitForRequest(
    (sent) => sent.method() === "POST" && sent.url().endsWith("/restore"),
  );
  await restore.click();
  await request;
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await expect(page.getByRole("menuitem", { name: "Details" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Restore task" })).toHaveCount(0);
});
