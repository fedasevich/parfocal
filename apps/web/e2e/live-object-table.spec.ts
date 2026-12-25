import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 90_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const table = (page: Page) => page.getByTestId("stage-object-table");
const toggle = (page: Page) => panel(page).getByRole("button", { name: "Object table" });

async function open(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
}

test("the object table opens under the slide, picks an object and downloads as CSV", async ({
  page,
}) => {
  await open(page);
  await expect(table(page)).toHaveCount(0);
  await toggle(page).click();
  const stage = await page.getByTestId("slide-stage").boundingBox();
  const csv = table(page).getByRole("button", { name: "CSV" });
  await expect(csv).toBeInViewport({ ratio: 1 });
  const csvBox = await csv.boundingBox();
  expect((csvBox?.x ?? 0) + (csvBox?.width ?? 0)).toBeLessThanOrEqual(
    (stage?.x ?? 0) + (stage?.width ?? 0),
  );
  const row = table(page).getByRole("row").filter({ hasText: "T4" }).first();
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveAttribute("data-current", "T4");
  await page.keyboard.press("x");
  await expect(row).toContainText("Disagree");

  const saved = page.waitForEvent("download");
  await csv.click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^objects-.+\.csv$/);
  const lines = (await readFile(await file.path(), "utf8")).trim().split("\n");
  expect(lines[0]).toMatch(/^ID,Kind,Score,Size,Your decision/);
  expect(lines.find((line) => /\/T4,/.test(line))).toContain("Disagree");

  await toggle(page).click();
  await expect(table(page)).toHaveCount(0);
});

test("a blind task offers no object table", async ({ page }) => {
  await askBlind(page);
  await open(page);
  await expect(toggle(page)).toHaveCount(0);
});
