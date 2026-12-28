import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("the task list of a project asks once for the states of all its tasks", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await page.goto(`/projects/${p07}?tab=tasks`);
  await expect(page.getByTestId("task-changed").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await page.getByTestId("task-changed").count()).toBeGreaterThan(1);
  expect(asked.filter((path) => path === `/api/projects/${p07}/review-task-states`)).toHaveLength(
    1,
  );
  expect(asked.filter((path) => path.startsWith("/api/review-tasks/"))).toEqual([]);
});
