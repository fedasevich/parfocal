import { expect, test } from "./a11y.ts";

const rt15 = "00000000-0000-4000-8007-000000000015";

test("Edit task is one page with no stepper, and one save writes a change from four sections", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt15}/edit`);
  const edit = page.getByTestId("task-edit");
  await expect(edit).toBeVisible();
  await expect(edit.getByRole("list", { name: "Steps" })).toHaveCount(0);
  await expect(edit.getByRole("heading", { level: 2 }).first()).toBeVisible();
  for (const name of ["Details", "Slides", "Reviewers", "Rules", "Task type"]) {
    await expect(edit.getByRole("region", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByTestId("task-edit-save")).toHaveAttribute("aria-disabled", "true");
  await expect(edit.getByRole("button", { name: "Discard" })).toHaveCount(0);

  await edit.getByRole("textbox", { name: "Task name" }).fill("Renamed on one page");

  const slides = edit.getByRole("region", { name: "Slides" });
  const rows = slides.getByTestId("task-edit-slide");
  const before = await rows.count();
  await slides.getByRole("button", { name: "Add slides" }).click();
  const dialog = page.getByRole("dialog", { name: "Add slides" });
  await dialog.getByRole("checkbox").first().check();
  await dialog.getByRole("button", { name: /^Add 1 slide/ }).click();
  await expect(rows).toHaveCount(before + 1);

  const reviewers = edit.getByRole("region", { name: "Reviewers" });
  await reviewers.getByRole("combobox", { name: "Who reviews" }).click();
  await page.getByRole("option").last().click();
  await page.keyboard.press("Escape");

  await edit
    .getByRole("region", { name: "Rules" })
    .getByRole("button", { name: "Raise Outline overlap" })
    .click();

  await expect(edit.getByRole("status")).toHaveText(
    "4 changes: name, slides, reviewers, outline overlap",
  );
  const sent = (method: string, path: RegExp) =>
    page.waitForRequest((r) => r.method() === method && path.test(r.url()));
  const slidesSent = sent("POST", /\/slides$/);
  const reviewerSent = sent("POST", /\/reviewers$/);
  const patchSent = sent("PATCH", new RegExp(`${rt15}$`));

  await page.getByTestId("task-edit-save").click();
  const slidesSentBody: unknown = (await slidesSent).postDataJSON();
  expect(slidesSentBody).toHaveProperty("slide_ids.length", 1);
  const reviewerSentBody: unknown = (await reviewerSent).postDataJSON();
  expect(reviewerSentBody).toMatchObject({ user_id: expect.any(String) });
  const patchSentBody: unknown = (await patchSent).postDataJSON();
  expect(patchSentBody).toMatchObject({
    name: "Renamed on one page",
    outline_overlap: expect.any(Number),
  });
  await expect(page).toHaveURL(/tab=tasks/);
  await expect(page.getByTestId("task-row").filter({ hasText: "RT-15" })).toContainText(
    "Renamed on one page",
  );
});

test("the task type section changes the type in the same save bar after a warning", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt15}/edit`);
  const edit = page.getByTestId("task-edit");
  const type = edit.getByRole("region", { name: "Task type" });
  await type.getByRole("radio", { name: /Annotate/ }).click();
  await type.getByRole("radio", { name: /Check a sample/ }).click();
  await expect(edit.getByRole("status")).toHaveText("1 change: task type");
  const patched = page.waitForRequest(
    (request) => request.method() === "PATCH" && request.url().endsWith(rt15),
  );
  await page.getByTestId("task-edit-save").click();
  await page
    .getByRole("dialog", { name: "Change the type of RT-15?" })
    .getByRole("button", { name: "Save changes" })
    .click();
  expect((await patched).postDataJSON()).toMatchObject({ kind: "annotate" });
  await expect(page).toHaveURL(/tab=tasks/);
});

test("Discard drops every change and every section sits in one column without a rail", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt15}/edit`);
  const edit = page.getByTestId("task-edit");
  const name = edit.getByRole("textbox", { name: "Task name" });
  const original = await name.inputValue();
  await name.fill("Something else");
  await expect(edit.getByRole("status")).toHaveText("1 change: name");
  await edit.getByRole("button", { name: "Discard" }).click();
  await expect(name).toHaveValue(original);
  await expect(edit.getByRole("button", { name: "Discard" })).toHaveCount(0);

  await expect(edit.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
  const lefts = await edit
    .locator('[data-slot="flow-main"] > *')
    .evaluateAll((zones) => [
      ...new Set(zones.map((zone) => Math.round(zone.getBoundingClientRect().left))),
    ]);
  expect(lefts).toHaveLength(1);
  await expect(edit.getByText("Outline overlap", { exact: true })).toBeVisible();
});

test("leaving with unsaved changes asks first", async ({ page }) => {
  await page.goto(`/tasks/${rt15}/edit`);
  const edit = page.getByTestId("task-edit");
  await edit.getByRole("textbox", { name: "Task name" }).fill("Unsaved");
  const asked: string[] = [];
  page.once("dialog", async (dialog) => {
    asked.push(dialog.message());
    await dialog.dismiss();
  });
  await edit.getByRole("link", { name: "Review tasks" }).click();
  await expect.poll(() => asked.length).toBe(1);
  await expect(page).toHaveURL(/\/edit$/);
});

test("renaming a task records only the name in the Details drawer activity", async ({ page }) => {
  await page.goto(`/tasks/${rt15}/edit`);
  const edit = page.getByTestId("task-edit");
  await edit.getByRole("textbox", { name: "Task name" }).fill("Renamed alone");
  await page.getByTestId("task-edit-save").click();
  await expect(page).toHaveURL(/tab=tasks/);
  await page.getByTestId("task-row").filter({ hasText: "RT-15" }).getByTestId("task-title").click();
  const lines = page.getByTestId("task-details").getByTestId("details-line");
  await expect(lines.filter({ hasText: "changed the name" })).toHaveCount(1);
  await expect(lines.filter({ hasText: "due" })).toHaveCount(0);
  await expect(lines.filter({ hasText: "description" })).toHaveCount(0);
});
