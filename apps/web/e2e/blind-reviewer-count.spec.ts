import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

async function progressOf(page: Page, viewer: string) {
  await page.goto(`/projects/${p07}?tab=tasks&as=${viewer}`);
  const row = page.getByRole("row").filter({ hasText: "RT-14" });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect(row.getByRole("progressbar").first()).toBeVisible();
  return row
    .getByRole("progressbar")
    .evaluateAll((bars) => bars.map((bar) => bar.getAttribute("aria-label")));
}

test("a blind reviewer sees a count only for themselves, the owner sees everyone's", async ({
  page,
}) => {
  const mine = await progressOf(page, "SM");
  const all = await progressOf(page, "DH");
  expect(mine).toHaveLength(1);
  expect(all).toHaveLength(2);
  expect(all).toContain(mine[0]);
  await page.goto(`/projects/${p07}?tab=tasks&as=SM`);
  await page.getByRole("row").filter({ hasText: "RT-14" }).getByTestId("task-title").click();
  await expect(page.getByTestId("details-reviewer").first()).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("progressbar")).toHaveCount(1);
});
