import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a reviewer sees no manager items in the task menu or drawer, only their own activity, and no 403 or 404", async ({
  page,
}) => {
  const overview: string[] = [];
  const refused: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/.*\/overview/.test(request.url())) overview.push(request.url());
  });
  page.on("response", (response) => {
    if (response.status() === 403 || response.status() === 404) refused.push(response.url());
  });

  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await expect(page.getByRole("menuitem", { name: "Details" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /^Nudge/ })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Edit task" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Delete task" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Details" }).click();

  const drawer = page.getByTestId("task-details");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Evaluation" })).toHaveCount(0);
  await expect(drawer.getByRole("link", { name: "Edit task" })).toHaveCount(0);
  await expect(drawer.getByTestId("details-attention")).toHaveCount(0);
  const lines = drawer.getByTestId("details-line");
  await expect(lines.first()).toBeVisible();
  await expect(lines.filter({ hasText: "Simona" })).toHaveCount(0);
  await expect(lines.filter({ hasText: "Lenka" }).first()).toBeVisible();

  expect(overview).toEqual([]);
  expect(refused.filter((url) => url.includes("/api/"))).toEqual([]);
});

test("a project owner still sees the manager items", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await expect(page.getByRole("menuitem", { name: "Edit task" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete task" })).toBeVisible();
});
