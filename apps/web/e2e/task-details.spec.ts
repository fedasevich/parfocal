import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a task row shows when it changed and opens a details drawer from its title", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await expect(row.getByTestId("task-changed")).toContainText("Changed");
  await row.getByTestId("task-title").click();
  const drawer = page.getByTestId("task-details");
  await expect(drawer).toContainText("RT-14");
  await expect(drawer.getByRole("heading", { name: "Dates" })).toBeVisible();
  await expect(drawer).toContainText("Created");
  await expect(drawer).toContainText("Last change");
  await expect(drawer.getByTestId("details-reviewer").first()).toContainText(/\d+ of \d+/);
  await expect(drawer.getByTestId("details-activity")).toContainText("made a decision");
  await expect(drawer.getByRole("link", { name: "Evaluation" })).toBeVisible();
  await expect(drawer.getByRole("link", { name: /Disagreements/ })).toBeVisible();
  await page.screenshot({ path: "test-results/task-details.png" });
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
});

test("the Details item of the row menu opens the same drawer", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Details" }).click();
  await expect(page.getByTestId("task-details")).toBeVisible();
});

test("a task description is edited and shows in the details drawer and the activity", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Edit task" }).click();
  const flow = page.getByTestId("task-edit");
  await flow.getByRole("textbox", { name: "Description" }).fill("Look at the tumour margins.");
  await page.getByTestId("task-edit-save").click();
  await page.getByTestId("task-edit-save").click();
  await page.getByTestId("task-edit-save").click();
  await expect(page).toHaveURL(/tab=tasks/);
  await page.getByTestId("task-row").filter({ hasText: "RT-14" }).getByTestId("task-title").click();
  const drawer = page.getByTestId("task-details");
  await expect(drawer).toContainText("Look at the tumour margins.");
  await expect(drawer.getByTestId("details-activity")).toContainText("The task was edited");
});
