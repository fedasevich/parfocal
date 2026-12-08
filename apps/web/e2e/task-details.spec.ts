import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a task row shows when it changed and opens a details drawer from its title", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await expect(row.getByTestId("task-changed")).toContainText("Changed");
  await row.getByTestId("task-title").click();
  const drawer = page.getByTestId("task-details");
  await expect(drawer).toContainText("RT-14");
  await expect(
    drawer.getByRole("heading", { name: /^Progress, \d+ of \d+ slides$/ }),
  ).toBeVisible();
  await expect(drawer.getByTestId("details-reviewer").first()).toContainText(/\d+\/\d+/);
  await expect(drawer.getByTestId("details-activity")).toContainText("made");
  await expect(drawer.getByRole("link", { name: "Evaluation" })).toBeVisible();
  await page.screenshot({ path: "test-results/task-details.png" });
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
});

test("the Details item of the row menu opens the same drawer", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Details" }).click();
  await expect(page.getByTestId("task-details")).toBeVisible();
});

test("a task description is edited and shows in the details drawer and the activity", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Edit task" }).click();
  const flow = page.getByTestId("task-edit");
  await flow.getByRole("textbox", { name: "Description" }).fill("Look at the tumour margins.");
  await page.getByTestId("task-edit-save").click();
  await expect(page).toHaveURL(/tab=tasks/);
  await page.getByTestId("task-row").filter({ hasText: "RT-14" }).getByTestId("task-title").click();
  const drawer = page.getByTestId("task-details");
  await expect(drawer).toContainText("Look at the tumour margins.");
  await expect(drawer.getByTestId("details-activity")).toContainText("changed the description");
});

test("the drawer leads with what waits, folds the activity by day and pages older lines", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  await page.getByTestId("task-row").filter({ hasText: "RT-14" }).getByTestId("task-title").click();
  const drawer = page.getByTestId("task-details");
  const attention = drawer.getByTestId("details-attention");
  await expect(attention).toContainText("disagreements open");
  await expect(attention.getByText("Resolve")).toBeVisible();
  await expect(drawer).not.toContainText("Dates");
  const activity = drawer.getByTestId("details-activity");
  await expect(activity.getByTestId("details-day").first()).toBeVisible();
  await expect(activity).toContainText(/made \d+ decisions/);
  const before = await activity.getByTestId("details-line").count();
  const older = drawer.getByRole("button", { name: "Show older" });
  await older.click();
  await expect
    .poll(async () => activity.getByTestId("details-line").count())
    .toBeGreaterThan(before);
  while ((await older.count()) > 0) await older.click({ timeout: 1500 }).catch(() => undefined);
  await expect(activity).toContainText("were assigned");
  expect(await activity.getByTestId("details-line").count()).toBeGreaterThan(before);
  await expect(drawer.getByRole("link", { name: "Open slides" })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Evaluation" })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Edit task" })).toBeVisible();
  await drawer.locator("[data-slot=drawer-body]").evaluate((node) => node.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/task-details-option-a.png" });
});
