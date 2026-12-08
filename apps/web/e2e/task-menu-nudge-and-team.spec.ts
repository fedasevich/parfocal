import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("nudging from a project row sends a real reminder and records it", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  const more = row.getByRole("button", { name: "More actions for RT-14" });
  await more.click();
  await page.getByRole("menuitem", { name: "Nudge Simona Marková", exact: true }).click();
  await expect(page.locator('[data-slot="toast"]')).toContainText("Nudge sent to Simona Marková");

  await page.getByRole("link", { name: "Team", exact: true }).click();
  await expect(page).toHaveURL(/\/team$/);
  const toggle = page
    .getByRole("region", { name: "Simona Marková", exact: true })
    .getByRole("button", { name: /tasks?$/ });
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  const line = page
    .getByRole("region", { name: "Simona Marková", exact: true })
    .getByRole("region", { name: /^RT-14 · / });
  await expect(line).toContainText("nudged just now");
});

test("Team page row menu shows Details, Edit task and Delete task for a manager", async ({
  page,
}) => {
  await page.goto("/team");
  const toggle = page
    .getByRole("region", { name: "Simona Marková", exact: true })
    .getByRole("button", { name: /tasks?$/ });
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  const line = page
    .getByRole("region", { name: "Simona Marková", exact: true })
    .getByRole("region", { name: /^RT-14 · / });
  await line.getByRole("button", { name: /^More actions for / }).click();
  for (const name of ["Details", "Edit task", "Delete task"]) {
    await expect(page.getByRole("menuitem", { name, exact: true })).toBeVisible();
  }
  await page.getByRole("menuitem", { name: "Details", exact: true }).click();
  await expect(page.getByTestId("task-details")).toBeVisible();
});
