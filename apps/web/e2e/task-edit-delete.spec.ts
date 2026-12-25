import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";
import { pickDate } from "./pick-date.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a task's title and due date are edited from its menu", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Edit task" }).click();
  await expect(page).toHaveURL(/\/tasks\/[^/]+\/edit$/);
  const flow = page.getByTestId("task-edit");
  await flow.getByRole("textbox", { name: "Task name" }).fill("Renamed in the edit flow");
  await pickDate(page, flow.getByLabel("Due date"), /30 December/);
  await page.getByTestId("task-edit-save").click();
  await expect(page).toHaveURL(/tab=tasks/);
  const edited = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await expect(edited).toContainText("Renamed in the edit flow");
  await expect(edited).toContainText("30 Dec");
});

test("a task is deleted from its menu after the confirm shows its decisions", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Delete task" }).click();
  const dialog = page.getByRole("dialog", { name: /Delete RT-14/ });
  await expect(dialog).toContainText(/\d+ decisions?/);
  await dialog.getByRole("button", { name: "Delete task" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("task-row").filter({ hasText: "RT-14" })).toHaveCount(0);
});

const openEdit = async (page: Page) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Edit task" }).click();
  await expect(page.getByTestId("task-edit")).toBeVisible();
};

test("the edit footer is pinned to the bottom of the viewport", async ({ page }) => {
  await openEdit(page);
  const bar = page.getByTestId("task-edit").getByRole("button", { name: "Save" });
  const box = await bar.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect(box).not.toBeNull();
  expect(height - ((box?.y ?? 0) + (box?.height ?? 0))).toBeLessThan(60);
});

test("slides are removed and added, a slide with decisions is refused, and Save keeps them", async ({
  page,
}) => {
  await openEdit(page);
  const flow = page.getByTestId("task-edit");
  const rows = flow.getByTestId("task-edit-slide");
  const before = await rows.count();
  await expect(flow.getByText("Has decisions, so it stays in the task").first()).toBeVisible();
  await expect(rows.first().getByRole("button", { name: /^Remove / })).toBeDisabled();
  await rows
    .last()
    .getByRole("button", { name: /^Remove / })
    .click();
  await expect(rows).toHaveCount(before - 1);
  await flow.getByRole("button", { name: "Add slides" }).click();
  const dialog = page.getByRole("dialog", { name: "Add slides" });
  await dialog.getByRole("checkbox").first().check();
  await dialog.getByRole("button", { name: /^Add 1 slide/ }).click();
  await expect(rows).toHaveCount(before);
  const post = page.waitForRequest((r) => r.method() === "POST" && /\/slides$/.test(r.url()));
  const gone = page.waitForRequest((r) => r.method() === "DELETE" && r.url().includes("/slides/"));
  await page.getByTestId("task-edit-save").click();
  const postBody: unknown = (await post).postDataJSON();
  expect(postBody).toHaveProperty("slide_ids.length", 1);
  await gone;
  await expect(page).toHaveURL(/tab=tasks/);
});

test("reviewers are added and removed through the picker, and one who started stays", async ({
  page,
}) => {
  await openEdit(page);
  const flow = page.getByTestId("task-edit");
  const section = flow.getByRole("region", { name: "Reviewers" });
  const picker = flow.getByRole("combobox", { name: "Who reviews" });
  await picker.click();
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  const countBefore = await section.getByRole("button", { name: /^Remove / }).count();
  await options.last().click();
  await expect(section.getByRole("button", { name: /^Remove / })).toHaveCount(countBefore + 1);
  await section
    .getByRole("button", { name: /^Remove / })
    .last()
    .click();
  await expect(section.getByRole("button", { name: /^Remove / })).toHaveCount(countBefore);
  await section
    .getByRole("button", { name: /^Remove / })
    .first()
    .click();
  await page.getByTestId("task-edit-save").click();
  await expect(page.getByTestId("task-edit")).toContainText(/started|at least one reviewer/);
});

test("the task page offers Edit task and Delete task", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await page.getByRole("menuitem", { name: "Evaluation", exact: true }).click();
  await page.getByTestId("task-page-menu").click();
  await expect(page.getByRole("menuitem", { name: "Edit task" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Delete task" }).click();
  await expect(page.getByRole("dialog", { name: /Delete RT-14/ })).toBeVisible();
});
