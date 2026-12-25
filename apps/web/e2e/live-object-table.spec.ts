import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 720 } });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });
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
  const row = table(page).locator("tbody tr").filter({ hasText: "T4" }).first();
  const find = table(page).getByRole("searchbox", { name: "Find an ID" });
  await find.fill("T4");
  await find.focus();
  let reached = false;
  for (let step = 0; step < 6 && !reached; step += 1) {
    await page.keyboard.press("Tab");
    reached = await row.evaluate((element) => element === document.activeElement);
  }
  expect(reached).toBe(true);
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveAttribute("data-current", "T4");
  await expect(row).toHaveAttribute("data-state", "selected");
  await page.keyboard.press("x");
  await expect(row).toContainText("Disagree");

  await find.fill("");
  const other = table(page).locator("tbody tr").filter({ hasText: "T2" }).first();
  const copy = other.getByRole("button", { name: /^Copy ID .*\/A1\/T2$/ });
  await copy.click();
  await expect(copy).toHaveAttribute("data-copied", "true");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /^[^/]+\/[^/]+\/A1\/T2$/,
  );
  await expect(panel(page)).toHaveAttribute("data-current", "T4");
  await other.click();
  await expect(panel(page)).toHaveAttribute("data-current", "T2");
  await expect(row).not.toHaveAttribute("data-state", "selected");

  const listed = await table(page).locator("tbody tr").count();
  const saved = page.waitForEvent("download");
  await csv.click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^objects-.+\.csv$/);
  const lines = (await readFile(await file.path(), "utf8")).trim().split("\n");
  expect(lines).toHaveLength(listed + 1);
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
