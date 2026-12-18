import { expect, type Locator, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt15 = "00000000-0000-4000-8007-000000000015";

const fontSize = (locator: Locator) =>
  locator.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error("no box");
  return found;
};

test("Edit task shows small breadcrumbs, the task name as the title below, and the code once", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt15}/edit`);
  const edit = page.getByTestId("task-edit");
  const crumbs = edit.getByRole("navigation", { name: "Breadcrumb" });
  const title = edit.getByRole("heading", { level: 2 }).first();
  await expect(title).toBeVisible();
  await expect(title).not.toHaveText("Edit task");
  await expect(crumbs).toContainText("Review tasks");
  const name = (await title.textContent()) ?? "";
  expect(name.length).toBeGreaterThan(0);
  await expect(crumbs).not.toContainText(name);
  expect(await fontSize(title)).toBeGreaterThan(await fontSize(crumbs));
  expect((await box(title)).y).toBeGreaterThanOrEqual(
    (await box(crumbs)).y + (await box(crumbs)).height - 1,
  );
  await expect(edit.getByText("RT-15", { exact: false }).filter({ visible: true })).toHaveCount(1);
});

test("New task shows small breadcrumbs with the title on its own line below", async ({ page }) => {
  await page.goto(`/projects/${p07}/tasks/new?scene=slides`);
  const flow = page.getByTestId("new-task");
  const crumbs = flow.getByRole("navigation", { name: "Breadcrumb" });
  const title = flow.getByRole("heading", { level: 2 }).first();
  await expect(title).toBeVisible();
  expect(await fontSize(title)).toBeGreaterThan(await fontSize(crumbs));
  const crumbBox = await box(crumbs);
  expect((await box(title)).y).toBeGreaterThanOrEqual(crumbBox.y + crumbBox.height - 1);
  const last = crumbs.getByRole("link", { name: "Review tasks" });
  await expect(last).toBeVisible();
  await expect(crumbs).not.toContainText((await title.textContent()) ?? "");
  await expect(crumbs.locator("a, span[aria-current]").last()).toHaveText("Review tasks");
});
