import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";
import { answer } from "./region-measurements-fake.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const taskPage = `/tasks/${rt14}/regions`;
const slidePage =
  "/projects/00000000-0000-4000-8003-000000000007/slides/00000000-0000-4000-8005-000000000001?as=DH";
const regionsShown = (page: Page) =>
  page
    .locator("tr[data-region]")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-region")));

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-slot="table-container"]');
    const root = document.documentElement;
    return (
      box !== null &&
      box.scrollWidth <= box.clientWidth + 1 &&
      root.scrollWidth <= root.clientWidth + 1
    );
  });

test("the evaluation opens the table of the whole task, grouped by slide", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/evaluation`);
  await page.getByRole("link", { name: "Open the table" }).click();
  await expect(page).toHaveURL(/\/regions$/);
  await expect(page.getByRole("heading", { name: "Measurements per region" })).toBeVisible();
  const first = page.getByRole("row", { name: /^T1 Tumor/ }).first();
  await expect(first).toContainText("23.716");
  await expect(first).toContainText("31,305");
  await expect(first).toContainText("1,320");
  await expect(page.getByRole("row", { name: /^Total/ })).toBeVisible();
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the table (CSV)" }).click();
  expect((await saved).suggestedFilename()).toBe("regions.csv");
});

test("the keyboard sorts, and the header and the total stay in view", async ({ page }) => {
  await answer(page, { regions: 200, classes: 6 });
  await page.goto(taskPage);
  const density = page.getByRole("button", { name: /^Cells per mm²/ });
  await density.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("columnheader", { name: /^Cells per mm²/ })).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  expect((await regionsShown(page))[0]).toBe("196");
  await page.locator('tr[data-region="1"]').scrollIntoViewIfNeeded();
  await expect(density).toBeInViewport();
  await expect(page.getByRole("row", { name: /^Total/ })).toBeInViewport();
  await expect(page.getByRole("columnheader", { name: "Class 5" })).toHaveCount(0);
  await page.getByRole("button", { name: "More cell classes (2)" }).click();
  await expect(page.getByRole("columnheader", { name: "Class 5" })).toBeVisible();
});

test("without a pixel size the mm² columns go and one sentence says why", async ({ page }) => {
  await answer(page, { regions: 1, pixelSize: false });
  await page.goto(taskPage);
  await expect(page.getByTestId("no-pixel-size")).toContainText("This slide has no pixel size");
  await expect(page.getByRole("columnheader")).toHaveCount(5);
  await expect(page.getByRole("columnheader", { name: /mm²/ })).toHaveCount(0);
});

test("on a phone the numbers stand in named columns and nothing scrolls sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await answer(page, { regions: 200, classes: 6 });
  await page.goto(taskPage);
  const row = page.locator('tr[data-region="1"]');
  await expect(page.getByRole("columnheader")).toHaveText([
    "Region",
    "Area, mm²",
    "Cells",
    "Per mm²",
  ]);
  await expect(row.getByRole("cell")).toHaveCount(4);
  await expect(row.getByRole("cell").nth(2)).toHaveText("75");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => noSidewaysScroll(page)).toBe(true);
  }
  await page.getByRole("combobox", { name: "Order of the regions" }).click();
  await page.getByRole("option", { name: "Most cells", exact: true }).click();
  await expect.poll(async () => (await regionsShown(page))[0]).toBe("200");
});

test("on the slide the row and the outline belong together", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(slidePage);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  await page
    .getByRole("button", { name: /^Region table of/ })
    .first()
    .click();
  const table = page.getByTestId("stage-region-table");
  const second = table.locator('tr[data-region="2"]');
  await second.focus();
  await page.keyboard.press("Enter");
  await expect(second).toHaveAttribute("data-state", "selected");
  await expect(page.getByTestId("result-set-regions").first()).toHaveAttribute(
    "data-picked",
    /:region:2$/,
  );
  const marked = page.getByTestId("result-set-regions").first();
  await table.locator('tr[data-region="1"]').hover();
  await expect(marked).toHaveAttribute("data-marked", "1");
  await page.mouse.move(5, 5);
  await expect(marked).toHaveAttribute("data-marked", "2");
  await table.getByRole("button", { name: "Close the region table" }).click();
  await expect(table).toHaveCount(0);
});

async function openReview(page: Page) {
  await page.goto(
    `/projects/00000000-0000-4000-8003-000000000007/slides/00000000-0000-4000-8005-000000000001?task=${rt14}&mode=review`,
  );
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await panel.getByRole("button", { name: "Region table" }).click();
  return panel;
}

test("in a review task the row marks its region and a click opens it", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openReview(page);
  const table = page.getByTestId("stage-region-table");
  const outlines = page.getByTestId("review-object-outlines");
  await expect(page.getByTestId("measured-set")).toHaveText(/\S/);
  await expect(table.locator("tr[data-region]")).toHaveCount(5);
  await expect(page.getByTestId("stage-inspector")).toContainText("5 (400 µm to 7.7 mm across)");
  await table.locator('tr[data-region="1"]').click();
  await expect(panel).toHaveAttribute("data-current", "T1");
  await expect(table.locator('tr[data-region="1"]')).toHaveAttribute("data-state", "selected");
  await table.locator('tr[data-region="2"]').hover();
  await expect(outlines).toHaveAttribute("data-current", "T2");
  await expect(panel).toHaveAttribute("data-current", "T1");
  await page.mouse.move(5, 5);
  await expect(outlines).toHaveAttribute("data-current", "T1");
});

test("a region that is not up for review is shown without losing the open object", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await answer(page, { regions: 200 });
  const panel = await openReview(page);
  const table = page.getByTestId("stage-region-table");
  await table.locator('tr[data-region="1"]').click();
  await expect(panel).toHaveAttribute("data-current", "T1");
  const far = table.locator('tr[data-region="190"]');
  await far.click();
  await expect(far).toHaveAttribute("data-state", "selected");
  await expect(panel).toHaveAttribute("data-current", "T1");
  await expect(table.getByRole("columnheader", { name: /^Region/ }).first()).toBeInViewport();
});

test("the keyboard reaches a row and shows where it is", async ({ page }) => {
  test.setTimeout(90_000);
  await openReview(page);
  const table = page.getByTestId("stage-region-table");
  await table.getByRole("button", { name: /^Cells per mm²/ }).focus();
  await page.keyboard.press("Tab");
  const first = table.locator("tr[data-region]").first();
  await expect(first).toBeFocused();
  expect(await first.evaluate((row) => getComputedStyle(row).outlineStyle)).toBe("solid");
  await page.keyboard.press("Space");
  await expect(first).toHaveAttribute("data-state", "selected");
});

for (const { width, scheme } of [
  { width: 1440, scheme: "dark" },
  { width: 1440, scheme: "light" },
  { width: 390, scheme: "dark" },
  { width: 390, scheme: "light" },
] as const)
  test(`no number is cut and every text can be read at ${width} pixels, ${scheme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: scheme });
    await answer(page, { regions: 30, classes: 6 });
    await page.goto(taskPage);
    await expect(page.locator('tr[data-region="1"]')).toBeVisible();
    const cut = await page
      .locator("tr td, tr th")
      .evaluateAll((cells) =>
        cells
          .filter((cell) => cell.scrollWidth > cell.clientWidth + 1)
          .map((cell) => cell.textContent),
      );
    expect(cut).toEqual([]);
    const button = page.getByRole("button", { name: "Download the table (CSV)" });
    await expect(button).toBeInViewport({ ratio: 1 });
  });
