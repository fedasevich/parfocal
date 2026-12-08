import { expect, type Locator, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const tasks = `/projects/${p07}?tab=tasks&as=DH`;
const rt09 = "00000000-0000-4000-8007-000000000009";
const rt13 = "00000000-0000-4000-8007-000000000013";
const rt14 = "00000000-0000-4000-8007-000000000014";
const rt15 = "00000000-0000-4000-8007-000000000015";
const at21 = "00000000-0000-4000-8007-000000000021";

const goInApp = (page: Page, url: string) =>
  page.evaluate((target) => {
    window.history.pushState({}, "", target);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, url);

const reopen = async (page: Page, taskId: string) => {
  await goInApp(page, tasks);
  await expect(page.getByTestId("task-row").first()).toBeVisible();
  await goInApp(page, `/tasks/${taskId}/edit`);
  await expect(page.getByTestId("task-edit")).toBeVisible();
};

const edit = (page: Page) => page.getByTestId("task-edit");

const openTab = async (flow: Locator, name: string) => {
  await flow
    .getByRole("navigation", { name: "Sections" })
    .getByRole("button", { name: new RegExp(name) })
    .click();
};

const save = async (page: Page) => {
  const button = page.getByTestId("task-edit-save");
  await button.focus();
  await button.press("Enter");
};

test("Counts as changes from the Rules tab after a confirm that says what it recounts", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt13}/edit`);
  const flow = edit(page);
  await openTab(flow, "Rules");
  await expect(flow.getByText("5-point certainty")).toBeVisible();
  await expect(flow.getByText("4 and 5 count as agree with the AI")).toBeVisible();
  await expect(flow.getByText("17 agree · 5 not sure · 6 disagree")).toBeVisible();

  await flow.getByRole("button", { name: "Raise Agree starts at" }).click();
  await expect(flow.getByText("5 counts as agree with the AI")).toBeVisible();
  await expect(flow.getByText("9 agree · 13 not sure · 6 disagree")).toBeVisible();
  await expect(page.getByTestId("task-edit-save")).toHaveText("Save changes");
  await save(page);

  const confirm = page.getByRole("dialog", { name: "Change Counts as on RT-13?" });
  await expect(confirm.getByTestId("recount")).toHaveText("Recounts 8 of 28 answers.");
  await confirm.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/tab=tasks/);

  await goInApp(page, `/tasks/${rt13}/evaluation`);
  const methods = page.locator("[data-methods]").first();
  await expect(methods).toContainText("Reviewers answered in the 5-point certainty style.");
  await expect(methods).toContainText("5 counts as agree with the AI");
  await expect(methods).toContainText("The decisions count as 9 agree, 6 disagree, 13 not sure.");
  await expect(methods).toContainText("changed Counts as on");
  await expect(methods).toContainText("(8 recounted)");
});

test("Cancel in the confirm keeps the mapping", async ({ page }) => {
  await page.goto(`/tasks/${rt13}/edit`);
  const flow = edit(page);
  await openTab(flow, "Rules");
  await flow.getByRole("button", { name: "Lower Disagree ends at" }).click();
  await save(page);
  const confirm = page.getByRole("dialog", { name: "Change Counts as on RT-13?" });
  await expect(confirm.getByTestId("recount")).toHaveText("Recounts 4 of 28 answers.");
  await confirm.getByRole("button", { name: /Cancel/ }).click();
  await expect(confirm).toBeHidden();
  await reopen(page, rt13);
  await openTab(edit(page), "Rules");
  await expect(edit(page).getByText("4 and 5 count as agree")).toBeVisible();
});

test("a signed-off task keeps its rules visible and locked with the reason", async ({ page }) => {
  await page.goto(`/tasks/${rt09}/edit`);
  const flow = edit(page);
  await openTab(flow, "Rules");
  await expect(flow.getByText("This task is signed off, so the mapping is locked.")).toBeVisible();
  await expect(flow.getByText("This task is signed off, so the overlap is locked.")).toBeVisible();
  await expect(flow.getByRole("textbox", { name: "Outline overlap" })).toBeDisabled();
  await openTab(flow, "Task type");
  await expect(flow.getByTestId("type-locked")).toContainText("This task is signed off");
  await expect(flow.getByRole("radio", { name: /Annotate/ })).toBeDisabled();
});

test("blind first is switched off and on again from the Rules tab of an annotate task", async ({
  page,
}) => {
  await page.goto(`/tasks/${at21}/edit`);
  await openTab(edit(page), "Rules");
  const blindFirst = edit(page).getByRole("switch", { name: "Blind first" });
  await expect(blindFirst).toBeChecked();
  await blindFirst.click();
  await expect(blindFirst).not.toBeChecked();
  await save(page);
  await expect(page).toHaveURL(/tab=tasks/);

  await reopen(page, at21);
  await openTab(edit(page), "Rules");
  await expect(edit(page).getByRole("switch", { name: "Blind first" })).not.toBeChecked();
  await edit(page).getByRole("switch", { name: "Blind first" }).click();
  await save(page);
  await expect(page).toHaveURL(/tab=tasks/);

  await reopen(page, at21);
  await openTab(edit(page), "Rules");
  await expect(edit(page).getByRole("switch", { name: "Blind first" })).toBeChecked();
});

test("a stricter outline overlap from the Rules tab adds a redraw against the AI outline to the queue", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt14}/disagreements`);
  await expect(page.getByRole("radio", { name: "All 7" })).toBeVisible();
  await expect(page.getByText("outline differs")).toHaveCount(0);

  await reopen(page, rt14);
  const flow = edit(page);
  await openTab(flow, "Rules");
  const overlap = flow.getByRole("textbox", { name: "Outline overlap" });
  await expect(overlap).toHaveValue("60");
  for (let step = 0; step < 3; step += 1) {
    await flow.getByRole("button", { name: "Raise Outline overlap" }).click();
  }
  await expect(overlap).toHaveValue("75");
  await save(page);
  await expect(page).toHaveURL(/tab=tasks/);

  await goInApp(page, `/tasks/${rt14}/disagreements`);
  await expect(page.getByRole("radio", { name: "All 8" })).toBeVisible();
  await expect(page.getByText("outline differs").first()).toBeVisible();
});

test("the due date from the Details tab is saved with Save changes", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/edit`);
  await edit(page).getByLabel("Due date").fill("2026-12-30");
  await save(page);
  await expect(page).toHaveURL(/tab=tasks/);
  await expect(page.getByTestId("task-row").filter({ hasText: "RT-14" })).toContainText("30 Dec");
});

test("the type of an untouched task switches to annotate after a warning", async ({ page }) => {
  await page.goto(`/tasks/${rt15}/edit`);
  const flow = edit(page);
  await openTab(flow, "Task type");
  await expect(flow.getByRole("radio", { name: /Review AI results/ })).toBeChecked();
  await flow.getByRole("radio", { name: /Annotate/ }).click();
  await expect(flow.getByText(/Saving resets the rules tied to the type/)).toBeVisible();
  await flow.getByRole("radio", { name: /Check a sample/ }).click();
  await save(page);

  const confirm = page.getByRole("dialog", { name: "Change the type of RT-15?" });
  await expect(confirm.getByTestId("type-warning")).toContainText("rules tied to the type reset");
  await confirm.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/tab=tasks/);

  await reopen(page, rt15);
  await openTab(edit(page), "Task type");
  await expect(edit(page).getByRole("radio", { name: /Annotate/ })).toBeChecked();
  await openTab(edit(page), "Rules");
  await expect(edit(page).getByRole("switch", { name: "Blind first" })).toBeVisible();
});

test("a task with decisions keeps its type visible and locked", async ({ page }) => {
  await page.goto(`/tasks/${rt13}/edit`);
  const flow = edit(page);
  await openTab(flow, "Task type");
  await expect(flow.getByTestId("type-locked")).toContainText("Reviewers already made decisions");
  await expect(flow.getByRole("radio", { name: /Review AI results/ })).toBeDisabled();
});

test("there is no task settings drawer, and Details offers Edit task", async ({ page }) => {
  await page.goto(tasks);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await expect(page.getByRole("menuitem", { name: "Task settings" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Details" }).click();
  const drawer = page.getByTestId("task-details");
  await drawer.getByRole("link", { name: "Edit task" }).click();
  await expect(page).toHaveURL(/\/tasks\/[^/]+\/edit$/);
});
