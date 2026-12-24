import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const codes = (page: Page) =>
  page
    .getByTestId("task-title")
    .evaluateAll((items) => items.map((item) => item.textContent?.split(" · ")[0]));

async function chipsMatchRows(page: Page) {
  const chips = page.getByTestId("tasks-toolbar").locator("button[aria-pressed]");
  const rows = page.getByTestId("task-row");
  for (const name of await chips.allInnerTexts()) {
    const count = Number(/(\d+)\s*$/.exec(name)?.[1]);
    const chip = chips.filter({ hasText: name.replace(/\s*\d+\s*$/, "") });
    await chip.click();
    await expect(rows).toHaveCount(count);
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "false");
  }
}

test("the task list sorts by last change and filters by reviewer, and keeps both", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const rows = page.getByTestId("task-row");
  await expect(rows.first()).toBeVisible();
  const all = await rows.count();

  await page.getByRole("combobox", { name: "Sort tasks" }).click();
  await page.getByRole("option", { name: "Last changed" }).click();
  await expect(page).toHaveURL(/sort=changed/);
  const sorted = await codes(page);

  await page.getByRole("button", { name: "Reviewer: anyone" }).click();
  await page.getByRole("listbox", { name: "Reviewer" }).getByRole("option").nth(1).click();
  await expect(page).toHaveURL(/reviewer=/);
  await expect(rows).not.toHaveCount(0);
  const narrowed = await codes(page);
  expect(narrowed.length).toBeLessThanOrEqual(all);
  expect(sorted.filter((code) => narrowed.includes(code))).toEqual(narrowed);

  await page.reload();
  await expect(page.getByRole("combobox", { name: "Sort tasks" })).toContainText("Last changed");
  await expect(page.getByRole("button", { name: /^Reviewer: (?!anyone)/ })).toBeVisible();
  await expect(rows).toHaveCount(narrowed.length);
  expect(await codes(page)).toEqual(narrowed);
  await chipsMatchRows(page);

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(rows).toHaveCount(all);
  await expect(page).not.toHaveURL(/reviewer=/);
  await expect(page).toHaveURL(/sort=changed/);
  await chipsMatchRows(page);
});
