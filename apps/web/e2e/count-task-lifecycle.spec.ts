import { expect, type Page, test } from "./a11y.ts";
import { chooseFromMenu, menuHas } from "./task-menu.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const ownDone = "00000000-0000-4000-8007-000000000033";

test.use({ viewport: { width: 1440, height: 900 } });

const tasksPage = `/projects/${p07}?tab=tasks&as=DH`;
const rowOf = (page: Page, code: string) => page.getByTestId("task-row").filter({ hasText: code });

test("a withdrawn counting task is read only, says so and can be restored", async ({ page }) => {
  await page.goto(`/tasks/${ownDone}/results?as=DH`);
  const results = page.getByTestId("count-results");
  await expect(results.getByRole("button", { name: /^Reopen the count of/ }).first()).toBeVisible();
  const status = await page.evaluate(
    async (url) => (await fetch(url, { method: "POST" })).status,
    `/api/review-tasks/${ownDone}/withdraw`,
  );
  expect(status).toBe(200);

  await page.reload();
  await expect(page.getByTestId("count-withdrawn")).toHaveText(
    "This task was withdrawn, so nobody can count in it any more.",
  );
  await expect(results.getByRole("button", { name: /^Reopen/ })).toHaveCount(0);

  await page.goto(tasksPage);
  const row = rowOf(page, "RT-33");
  expect(await menuHas(page, row, "Duplicate task")).toBe(false);
  await chooseFromMenu(page, row, "Restore task");
  await page.goto(`/tasks/${ownDone}/results?as=DH`);
  await expect(results.getByRole("button", { name: /^Reopen the count of/ }).first()).toBeVisible();
  await expect(page.getByTestId("count-withdrawn")).toHaveCount(0);
});

test("deleting a counting task archives it and speaks of counts", async ({ page }) => {
  await page.goto(tasksPage);
  await chooseFromMenu(page, rowOf(page, "RT-33"), "Delete task");
  const dialog = page.getByRole("dialog", { name: /Delete RT-33/ });
  await expect(dialog).toContainText("The counts made in this task go away with it.");
  await expect(dialog).not.toContainText(/review|decision/i);
  const removed = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      response.url().endsWith(`/api/review-tasks/${ownDone}`),
  );
  await dialog.getByRole("button", { name: "Delete task" }).click();
  expect((await removed).status()).toBe(204);
  await expect(dialog).toHaveCount(0);
  await expect(rowOf(page, "RT-33")).toHaveCount(0);
  await expect(rowOf(page, "RT-32")).toHaveCount(1);
});

test("the edit page of a counting task shows everyone it says are picked", async ({ page }) => {
  await page.goto(`/tasks/${ownDone}/edit?as=DH`);
  const people = page.locator("#task-edit-reviewers");
  await expect(people).toContainText("3 picked");
  await expect(people.getByRole("button", { name: /^Remove / })).toHaveCount(3);
});

test("a slide that is already counted has no remove button beside the reason", async ({ page }) => {
  await page.goto(`/tasks/${ownDone}/edit?as=DH`);
  const slide = page.getByTestId("task-edit-slide").first();
  await expect(slide).toContainText("Already counted, so it stays in the task");
  await expect(slide.getByRole("button", { name: /^Remove / })).toHaveCount(0);
});

test("a task counts as in progress once anyone changed a count", async ({ page }) => {
  await page.goto(tasksPage);
  await expect(rowOf(page, "RT-31")).toContainText("Counting");
  await expect(rowOf(page, "RT-31")).not.toContainText("Assigned");
});

test("the agreement says which cells each number covers", async ({ page }) => {
  await page.goto(`/tasks/${ownDone}/results?as=DH`);
  const pairs = page.getByTestId("count-pairs");
  await expect(pairs).toContainText("Same state covers every cell in its row.");
  await expect(pairs.getByTestId("few-cells").first()).toHaveText(/^Only \d+ cells?$/);
  await pairs.getByRole("button", { name: "How to read the agreement" }).click();
  await expect(page.getByTestId("agreement-about")).toContainText("agreement beyond chance");
});
