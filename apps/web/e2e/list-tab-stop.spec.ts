import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const withResults = "00000000-0000-4000-8005-000000000005";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

async function ready(page: Page, address: string) {
  await page.goto(address);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 40_000,
  });
}

const camera = (page: Page) => page.getByTestId("slide-host").getAttribute("data-camera");

test("the AI objects of an annotate task take one tab stop", async ({ page }) => {
  await ready(page, `/projects/${p07}/slides/${withResults}?task=${annotateTask}&as=DH`);
  const rows = page.locator('button[data-testid="task-object"]');
  await expect(rows).toHaveCount(6);
  const after = page.getByRole("button", { name: /^Guided check/ });

  await after.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator('[data-testid="task-object"]:focus')).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(after).toBeFocused();
  await page.keyboard.press("Shift+Tab");

  const before = await camera(page);
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(rows.nth(5)).toBeFocused();
  await expect(rows.nth(5)).toBeInViewport();
  await page.keyboard.press("Home");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(2)).toBeFocused();
  expect(await camera(page)).toBe(before);

  await page.keyboard.press("Enter");
  await expect(rows.nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(rows.nth(2)).toBeFocused();
  await page.keyboard.press("j");
  await expect(rows.nth(2)).toHaveAttribute("aria-pressed", "false");
  await expect(rows.nth(2)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(after).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(rows.nth(2)).toBeFocused();
});

test("the Review list of objects takes one tab stop", async ({ page }) => {
  await ready(page, `/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const rows = panel.getByTestId("object-list").locator("button[data-list-item], li > button");
  const count = await rows.count();
  expect(count).toBeGreaterThan(2);
  const after = panel.getByRole("button", { name: "Show the cells" });

  await after.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rows.nth(1)).toHaveAttribute("aria-current", "true");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(rows.nth(count - 1)).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  await expect(after).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(rows.nth(1)).toBeFocused();
});

test("the cells of the sample take one tab stop and the focus follows the picked cell", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __parfocalFake: unknown }).__parfocalFake = { cellSample: 200 };
  });
  await ready(page, `/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  const grid = page.getByTestId("stage-cells-grid");
  const tiles = grid.locator("[data-crop]");
  await expect(tiles).toHaveCount(200);
  await expect(grid.locator('[data-crop][tabindex="0"]')).toHaveCount(1);

  await tiles.nth(1).click();
  await expect(tiles.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(tiles.nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(tiles.nth(2)).toBeFocused();
  await page.keyboard.press("End");
  await expect(tiles.nth(199)).toHaveAttribute("aria-pressed", "true");
  await expect(tiles.nth(199)).toBeFocused();
  await expect(tiles.nth(199)).toBeInViewport();
  await page.keyboard.press("Home");
  await expect(tiles.first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(grid.locator("[data-crop]:focus")).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(tiles.first()).toBeFocused();
});

test("a click on a cell and an arrow leave Space and drag moving the slide", async ({ page }) => {
  await ready(page, `/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  const tiles = page.getByTestId("stage-cells-grid").locator("[data-crop]");
  await expect(tiles).toHaveCount(3);
  await tiles.first().click();
  await page.keyboard.press("ArrowRight");
  await expect(tiles.nth(1)).toHaveAttribute("aria-pressed", "true");
  let before = "";
  await expect
    .poll(async () => {
      const was = before;
      before = (await camera(page)) ?? "";
      return was === before;
    })
    .toBe(true);
  const box = await page.getByTestId("slide-stage").boundingBox();
  if (box === null) throw new Error("no stage");
  await page.keyboard.down(" ");
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 3 + 120, box.y + box.height / 3 + 80, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up(" ");
  await expect.poll(() => camera(page)).not.toBe(before);
  await expect(tiles.nth(1)).toHaveAttribute("aria-pressed", "true");
});
