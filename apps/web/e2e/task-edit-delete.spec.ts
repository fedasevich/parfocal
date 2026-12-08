import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a task's title and due date are edited from its menu", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Edit task" }).click();
  await expect(page).toHaveURL(/\/tasks\/[^/]+\/edit$/);
  const flow = page.getByTestId("task-edit");
  await flow.getByRole("textbox", { name: "Task name" }).fill("Renamed in the edit flow");
  await flow.getByLabel("Due date").fill("2026-12-30");
  await page.getByTestId("task-edit-save").click();
  await page.getByTestId("task-edit-save").click();
  await page.getByTestId("task-edit-save").click();
  await expect(page).toHaveURL(/tab=tasks/);
  const edited = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await expect(edited).toContainText("Renamed in the edit flow");
  await expect(edited).toContainText("30 Dec");
});

test("a task is deleted from its menu after the confirm shows its decisions", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Delete task" }).click();
  const dialog = page.getByRole("dialog", { name: /Delete RT-14/ });
  await expect(dialog).toContainText(/\d+ decisions?/);
  await dialog.getByRole("button", { name: "Delete task" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("task-row").filter({ hasText: "RT-14" })).toHaveCount(0);
});

test("a reviewer who has started cannot be removed in the edit flow", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Edit task" }).click();
  await page.getByTestId("task-edit-save").click();
  await page.getByTestId("task-edit-save").click();
  const boxes = page.getByTestId("task-edit").getByRole("checkbox", { checked: true });
  await boxes.first().click();
  await page.getByTestId("task-edit-save").click();
  await expect(page.getByTestId("task-edit")).toContainText(/started|at least one reviewer/);
});

test("the task page offers Edit task and Delete task", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Evaluation", exact: true }).click();
  await page.getByTestId("task-page-menu").click();
  await expect(page.getByRole("menuitem", { name: "Edit task" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Delete task" }).click();
  await expect(page.getByRole("dialog", { name: /Delete RT-14/ })).toBeVisible();
});
