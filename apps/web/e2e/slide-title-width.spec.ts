import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const minimumTitleWidth = 90;

test.use({ viewport: { width: 1024, height: 700 } });

test("the remote tumor_090 title keeps a readable width and its row stays inside the Slides tab at 1024 px", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const row = page.getByTestId("slide-row").filter({ hasText: "tumor_090" });
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(row.getByText("remote", { exact: true })).toBeVisible();
  const title = row.getByTestId("slide-title");
  const box = await title.boundingBox();
  const frame = await page.getByTestId("slides-table").boundingBox();
  if (!box || !frame) throw new Error("nothing to measure");
  expect(box.width).toBeGreaterThanOrEqual(minimumTitleWidth);
  const badge = await row.getByText("remote", { exact: true }).boundingBox();
  if (!badge) throw new Error("no badge");
  expect(badge.x + badge.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
  const scroller = page.getByTestId("slides-table").locator('[data-slot="table-container"]');
  const sizes = await scroller.evaluate((element) => ({
    scroll: element.scrollWidth,
    client: element.clientWidth,
  }));
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.client);
  await expect(title).toHaveAttribute("title", /tumor_090/);
});
