import { expect, type Page, test } from "./a11y.ts";

const newTask = "/projects/00000000-0000-4000-8003-000000000007/tasks/new";

const flow = (page: Page) => page.getByTestId("new-task");

type Created = { slide_ids: string[] };

function createRequests(page: Page) {
  const sent: Created[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/review-tasks")) {
      sent.push(request.postDataJSON() as Created);
    }
  });
  return sent;
}

test("Clear, two ticked loose slides and Send create a task with exactly those two", async ({
  page,
}) => {
  const sent = createRequests(page);
  await page.goto(`${newTask}?scene=slides`);
  const slides = flow(page);
  await expect(slides.getByText(/^12 slides picked/)).toBeVisible();

  await slides.getByRole("button", { name: "Clear" }).click();
  await expect(slides.getByText("No slides picked yet.")).toBeVisible();

  await slides.getByRole("button", { name: "Show the slides of Outside any folder" }).click();
  const rows = slides.getByTestId("slides-of-outside");
  const boxes = rows.getByRole("checkbox");
  expect(await boxes.count()).toBeGreaterThanOrEqual(3);
  const loose = rows.locator("[data-slide-id]");
  const first = await loose.nth(0).getAttribute("data-slide-id");
  const second = await loose.nth(1).getAttribute("data-slide-id");
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await expect(slides.getByText(/^2 slides picked/)).toBeVisible();
  await expect(slides.getByRole("checkbox", { name: "Outside any folder" })).toHaveAttribute(
    "aria-checked",
    "mixed",
  );
  await slides.getByRole("radio", { name: /^PathoSAM/ }).click();

  for (const step of ["Reviewers", "What to check", "How it runs", "Send"]) {
    await slides.getByRole("button", { name: "Next" }).click();
    await expect(slides.locator('[aria-current="step"]')).toHaveText(new RegExp(step));
  }
  await slides.getByRole("button", { name: /^Create and notify/ }).click();
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  expect([...(sent[0]?.slide_ids ?? [])].sort()).toEqual([first, second].sort());
});

test("the search narrows the rows and Select all ticks what is shown", async ({ page }) => {
  await page.goto(`${newTask}?scene=slides`);
  const slides = flow(page);
  await slides.getByRole("button", { name: "Clear" }).click();
  await slides.getByRole("textbox", { name: "Find a slide in the task" }).fill("S26-04812");
  await slides.getByRole("button", { name: "Select all" }).click();
  await slides.getByRole("textbox", { name: "Find a slide in the task" }).fill("");
  await expect(slides.getByText(/^3 slides picked/)).toBeVisible();
  await expect(slides.getByRole("checkbox", { name: "Folder S26-04812" })).toBeChecked();
});

test("Add slides lists a slide unticked in a group and puts it back", async ({ page }) => {
  await page.goto(`${newTask}?scene=slides`);
  const slides = flow(page);
  await slides.getByRole("checkbox", { name: "Folder S26-04812" }).click();
  await expect(slides.getByText(/^9 slides picked/)).toBeVisible();
  await slides.getByRole("button", { name: "Add slides" }).click();
  const add = page.getByRole("dialog", { name: "Add slides" });
  await add.getByRole("checkbox").first().click();
  await add.getByRole("button", { name: "Add 1 slide" }).click();
  await expect(add).toBeHidden();
  await expect(slides.getByText(/^10 slides picked/)).toBeVisible();
});
