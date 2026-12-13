import { expect, type Page, test } from "./a11y.ts";

const newTask = "/projects/00000000-0000-4000-8003-000000000007/tasks/new";
const rt15 = "00000000-0000-4000-8007-000000000015";

type SlideRef = { slide_id: string };

const names = (page: Page, testId: string) =>
  page.getByTestId(testId).locator("b").allTextContents();

test("the New task wizard reorders slides with the arrow keys and sends that order", async ({
  page,
}) => {
  const sent: { slide_ids: string[] }[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/review-tasks")) {
      sent.push(request.postDataJSON() as { slide_ids: string[] });
    }
  });
  await page.goto(`${newTask}?scene=slides`);
  const flow = page.getByTestId("new-task");
  const order = flow.getByTestId("task-slide-order");
  await expect(order).toBeVisible();
  const before = await names(page, "task-slide-order");
  const idsOf = () =>
    order
      .getByTestId("task-slide-order-row")
      .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-slide-id") ?? ""));
  const initialIds = await idsOf();
  const handles = flow.getByTestId("slide-order-handle");
  await handles.first().focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(flow.getByTestId("slide-order-status")).toContainText("moved to position 3 of");
  await expect(handles.nth(2)).toBeFocused();
  const after = await names(page, "task-slide-order");
  expect(after.slice(0, 3)).toEqual([before[1], before[2], before[0]]);

  await order
    .getByTestId("task-slide-order-row")
    .nth(3)
    .dragTo(order.getByTestId("task-slide-order-row").first());
  const dragged = await names(page, "task-slide-order");
  expect(dragged[0]).toBe(after[3]);
  const shownIds = await idsOf();

  for (let step = 0; step < 4; step += 1) {
    await flow.getByRole("button", { name: "Next" }).click();
  }
  await flow.getByRole("button", { name: /^Create and notify/ }).click();
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  expect(sent).toHaveLength(1);
  const sentIds = sent[0]?.slide_ids ?? [];
  expect(sentIds.length).toBeGreaterThan(2);
  expect(sentIds).toEqual(shownIds.filter((id) => sentIds.includes(id)));
  expect(shownIds[0]).not.toBe(initialIds[0]);
});

test("Edit task reorders the slides and the reviewer's list follows the saved order", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt15}/edit`);
  const edit = page.getByTestId("task-edit");
  const rows = edit.getByTestId("task-edit-slide");
  await expect(rows.first()).toBeVisible();
  const before = await names(page, "task-edit-slides");
  expect(before.length).toBeGreaterThan(2);
  const handles = edit.getByTestId("slide-order-handle");
  await handles.nth(1).focus();
  await page.keyboard.press("ArrowUp");
  await expect(edit.getByTestId("slide-order-status")).toContainText("moved to position 1 of");
  await expect(handles.first()).toBeFocused();
  const after = await names(page, "task-edit-slides");
  expect(after.slice(0, 2)).toEqual([before[1], before[0]]);
  await expect(edit.getByRole("status")).toBeVisible();

  const detail = (id: string) =>
    page.evaluate(async (taskId) => {
      const response = await fetch(`/api/review-tasks/${taskId}`);
      return ((await response.json()) as { slides: SlideRef[] }).slides.map(
        (slide) => slide.slide_id,
      );
    }, id);
  const original = await detail(rt15);
  await page.getByTestId("task-edit-save").click();
  await expect(page).toHaveURL(/tab=tasks/);
  const saved = await detail(rt15);
  expect(saved).toHaveLength(original.length);
  expect(saved.slice(0, 2)).toEqual([original[1], original[0]]);
  expect(saved.slice(2)).toEqual(original.slice(2));

  const row = page.getByTestId("task-row").filter({ hasText: "RT-15" });
  await row.getByTestId("task-title").click();
  const open = page.getByTestId("task-details").getByRole("link", { name: "Open slides" });
  await expect(open).toHaveAttribute("href", new RegExp(`/slides/${saved[0]}`));
  expect(saved[0]).toBe(original[1]);
});
