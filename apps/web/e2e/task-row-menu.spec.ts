import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a task row keeps at most one action button beside its menu", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const rows = page.getByTestId("task-row");
  await expect(rows.first()).toBeVisible();
  const counts = await rows.evaluateAll((items) =>
    items.map(
      (item) =>
        [...item.querySelectorAll("button, a")].filter(
          (node) =>
            node.getAttribute("data-testid") !== "task-row-menu" &&
            node.closest("td:last-child") !== null,
        ).length,
    ),
  );
  expect(Math.max(...counts)).toBeLessThanOrEqual(1);
});

test("the former row buttons open from the three dots menu", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  const more = row.getByRole("button", { name: "More actions for RT-14" });
  await more.click();
  await expect(page.getByRole("menuitem", { name: "Slides" })).toHaveAttribute("href", /task=/);
  await page.keyboard.press("Escape");
  for (const [item, path] of [
    ["Evaluation", /\/evaluation$/],
    ["Disagreements", /\/disagreements/],
  ] as const) {
    await more.click();
    await page.getByRole("menuitem", { name: item, exact: true }).click();
    await expect(page).toHaveURL(path);
    await page.goBack();
  }
  await more.click();
  await page.getByRole("menuitem", { name: /^Nudge/ }).click();
  await expect(page.locator('[data-slot="toast"]')).toContainText("Nudge sent to Simona Marková");
});

test("the menu opens from the keyboard and its items are reached with the arrow keys", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const more = page
    .getByTestId("task-row")
    .filter({ hasText: "RT-14" })
    .getByRole("button", { name: "More actions for RT-14" });
  await more.focus();
  await page.keyboard.press("Enter");
  const items = page.getByRole("menuitem");
  await expect(items.first()).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[role="menuitem"]:focus')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(items).toHaveCount(0);
});

test("a person's task line on the team screen has its actions in the menu", async ({ page }) => {
  await page.goto("/team");
  const toggle = page
    .getByRole("region", { name: "Simona Marková", exact: true })
    .getByRole("button", { name: /tasks?$/ });
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  const line = page
    .getByRole("region", { name: "Simona Marková", exact: true })
    .getByRole("region", { name: /^RT-14 · / });
  await expect(line.getByRole("button", { name: "Nudge" })).toHaveCount(0);
  await expect(line.getByRole("button", { name: "Reassign" })).toHaveCount(0);
  await line.getByRole("button", { name: /^More actions for / }).click();
  for (const name of ["Slides", "Evaluation", "Disagreements", "Nudge", "Reassign"]) {
    await expect(page.getByRole("menuitem", { name, exact: true })).toBeVisible();
  }
});
