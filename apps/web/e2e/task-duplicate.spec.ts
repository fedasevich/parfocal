import type { TaskDraft } from "@parfocal/api-client";
import { expect, test } from "./a11y.ts";
import { chooseFromMenu } from "./task-menu.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("Duplicate opens the new task stepper filled from the old task and sends another result set", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await chooseFromMenu(page, row, "Duplicate task");
  const flow = page.getByTestId("new-task");
  await expect(flow.getByRole("heading", { name: "New review task" })).toBeVisible();
  await expect(page).not.toHaveURL(/copy=/);
  await flow.getByRole("button", { name: "Next" }).click();
  await expect(flow.locator('[aria-current="step"]')).toHaveText(/Slides/);
  await flow.getByRole("radio", { name: /SAM/ }).first().click();
  await flow.getByRole("button", { name: "Next" }).click();
  await expect(flow.locator('[aria-current="step"]')).toHaveText(/Reviewers/);
  await flow.getByRole("button", { name: "Next" }).click();
  await flow.getByRole("button", { name: "Next" }).click();
  await flow.getByRole("button", { name: "Next" }).click();
  await expect(flow.locator('[aria-current="step"]')).toHaveText(/Send/);
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await flow.getByRole("button", { name: /^Create and notify/ }).click();
  const body = (await created).postDataJSON() as TaskDraft;
  expect(body.name).toBe("Round 2 · CAMELYON v1.0 copy");
  expect((body.slide_ids ?? []).length).toBeGreaterThan(0);
  expect(body.reviewer_ids).toHaveLength(2);
  expect(body.result_sets).toHaveLength((body.slide_ids ?? []).length);
  expect(body).not.toHaveProperty("decisions");
});

test("a reviewer has no Duplicate item", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  await row.getByRole("button", { name: "More actions for RT-14" }).click();
  await expect(page.getByRole("menuitem", { name: "Details" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Duplicate task" })).toHaveCount(0);
});
