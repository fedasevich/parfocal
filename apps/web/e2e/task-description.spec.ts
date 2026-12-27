import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const newTask = `/projects/${p07}/tasks/new`;
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1440, height: 900 } });

test("a description set in the wizard is sent and reaches My work and its preview", async ({
  page,
}) => {
  await page.goto(`${newTask}?scene=slides`);
  const flow = page.getByTestId("new-task");
  await flow
    .getByRole("textbox", { name: "Description" })
    .fill("Look at the margins.\nSkip the pen marks.");
  await expect(flow.getByText("40 of 2000")).toBeVisible();
  for (const step of ["Reviewers", "What to check", "How it runs", "Send"]) {
    await flow.getByRole("button", { name: "Next" }).click();
    await expect(flow.locator('[aria-current="step"]')).toHaveText(new RegExp(step));
  }
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await flow.getByRole("button", { name: "Create and notify 2 reviewers" }).click();
  expect(((await created).postDataJSON() as { description?: string }).description).toBe(
    "Look at the margins.\nSkip the pen marks.",
  );
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  await page.getByRole("button", { name: "Show the sidebar" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "My work" })
    .click();
  await expect(page.getByText("Look at the margins.").first()).toBeVisible();
  await page.getByText("Look at the margins.").first().click();
  const preview = page.getByRole("complementary", { name: /^Preview of/ });
  await expect(preview.getByText("Description")).toBeVisible();
  await expect(preview.getByText("Look at the margins.")).toBeVisible();
});

test("a seeded description shows on the card, in the preview and in the viewer", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/my-work?tab=review");
  const list = page.getByRole("list", { name: "Your tasks" });
  await expect(list.getByText("Check the tumor margins first")).toBeVisible();
  await list.getByRole("button", { name: /Round 2/ }).click();
  const preview = page.getByRole("complementary", { name: /^Preview of/ });
  await expect(preview.getByText("Description")).toBeVisible();
  await expect(preview.getByText("Ignore the pen marks near the slide edge.")).toBeVisible();

  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  const about = page.getByRole("button", { name: "About this task" });
  await expect(about).toHaveAttribute("aria-expanded", "true", { timeout: 30_000 });
  await expect(
    page.getByText("Mark a region unsure when stain quality is the problem."),
  ).toBeVisible();
  await about.click();
  await expect(about).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect(page.getByRole("button", { name: "About this task" })).toHaveAttribute(
    "aria-expanded",
    "false",
    { timeout: 30_000 },
  );
});

test("a task without a description shows nothing extra", async ({ page }) => {
  await page.goto(`${newTask}?scene=slides`);
  const flow = page.getByTestId("new-task");
  for (const step of ["Reviewers", "What to check", "How it runs", "Send"]) {
    await flow.getByRole("button", { name: "Next" }).click();
    await expect(flow.locator('[aria-current="step"]')).toHaveText(new RegExp(step));
  }
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await flow.getByRole("button", { name: "Create and notify 2 reviewers" }).click();
  expect("description" in ((await created).postDataJSON() as object)).toBe(false);
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  await page.getByRole("button", { name: "Show the sidebar" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "My work" })
    .click();
  const list = page.getByRole("list", { name: "Your tasks" });
  await expect(list.getByText("Check the tumor margins first")).toHaveCount(1);
  await list
    .getByRole("button", { name: /New from/ })
    .first()
    .click();
  const preview = page.getByRole("complementary", { name: /^Preview of/ });
  await expect(preview.getByText("Task", { exact: true })).toBeVisible();
  await expect(preview.getByText("Description")).toHaveCount(0);
});
