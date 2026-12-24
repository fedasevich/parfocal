import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

const cells = { C1: { x: 300, y: 240 }, C2: { x: 520, y: 300 }, C3: { x: 420, y: 520 } };
const emptyTissue = { x: 400, y: 380 };

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const card = (page: Page) => page.getByTestId("stage-review-objects");
const grid = (page: Page) => page.getByTestId("stage-cells-grid");
const bar = (page: Page) => page.getByTestId("cell-type-bar");
const tile = (page: Page, cell: string) =>
  grid(page).getByRole("button", { name: new RegExp(`^${cell} `) });

async function settledCamera(page: Page) {
  let last = "";
  let steady = 0;
  await expect
    .poll(
      async () => {
        const now = (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "";
        steady = now !== "" && now === last ? steady + 1 : 0;
        last = now;
        return steady >= 3;
      },
      { intervals: [150] },
    )
    .toBe(true);
  const [x = 0, y = 0, zoom = 0] = last.split(",").map(Number);
  return { x, y, zoom };
}

async function onScreen(page: Page, at: { x: number; y: number }) {
  const camera = await settledCamera(page);
  const box = await page.getByTestId("slide-host").boundingBox();
  if (box === null) throw new Error("the slide has no box");
  const scale = 2 ** camera.zoom;
  const spot = {
    x: box.x + (at.x - camera.x) * scale + box.width / 2,
    y: box.y + (at.y - camera.y) * scale + box.height / 2,
  };
  const bare = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="slide-host"]') !== null,
    spot,
  );
  expect(bare).toBe(true);
  return spot;
}

async function clickSlide(page: Page, at: { x: number; y: number }) {
  const spot = await onScreen(page, at);
  await page.mouse.click(spot.x, spot.y);
}

async function openCells(page: Page) {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect(grid(page).locator("[data-crop]")).toHaveCount(3);
}

async function selected(page: Page, cell: string) {
  await expect(card(page)).toHaveAttribute("data-current", cell);
  await expect(tile(page, cell)).toHaveAttribute("aria-pressed", "true");
  await expect(bar(page)).toBeVisible();
}

async function nothingSelected(page: Page) {
  await expect(card(page)).toHaveAttribute("data-current", "");
  await expect(grid(page).locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await expect(grid(page)).not.toContainText("decide");
}

test("empty tissue, a second click and Esc each unselect, and a pan does not", async ({ page }) => {
  await openCells(page);
  await page.keyboard.press("ArrowRight");
  await selected(page, "C1");
  await expect(grid(page)).toContainText("decide");
  await clickSlide(page, emptyTissue);
  await nothingSelected(page);

  await clickSlide(page, cells.C1);
  await selected(page, "C1");
  await page.waitForTimeout(500);
  await clickSlide(page, cells.C1);
  await nothingSelected(page);

  await tile(page, "C1").click();
  await selected(page, "C1");
  const before = await settledCamera(page);
  const from = await onScreen(page, emptyTissue);
  const drag = async () => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 40, { steps: 6 });
    await page.mouse.up();
  };
  await drag();
  await selected(page, "C1");
  await page.keyboard.press("h");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-tool", "hand");
  await drag();
  expect((await settledCamera(page)).x).not.toBe(before.x);
  await selected(page, "C1");
  await page.keyboard.press("v");

  await page.keyboard.press("Escape");
  await nothingSelected(page);
  await expect(grid(page)).toBeVisible();
});

test("the first click on a cell the app had selected keeps it, the next one unselects it", async ({
  page,
}) => {
  await openCells(page);
  await page.keyboard.press("ArrowRight");
  await selected(page, "C1");
  await clickSlide(page, cells.C1);
  await page.waitForTimeout(500);
  await selected(page, "C1");
  await clickSlide(page, cells.C1);
  await nothingSelected(page);
});

test("a double click on a cell leaves it selected", async ({ page }) => {
  await openCells(page);
  const spot = await onScreen(page, cells.C1);
  await page.mouse.dblclick(spot.x, spot.y);
  await selected(page, "C1");
});

test("Esc closes the note, then a menu, then the selection, then the strip", async ({ page }) => {
  await openCells(page);
  await tile(page, "C1").click();
  await bar(page).getByRole("button", { name: /Agree/ }).click();
  await expect(tile(page, "C1")).toHaveAttribute("data-decision", "agree");
  await selected(page, "C1");

  await page.keyboard.press("Shift+N");
  const note = page.getByTestId("stage-object-notes").getByRole("textbox").first();
  await expect(note).toBeFocused();
  const boxes = page.getByTestId("stage-object-notes").getByRole("textbox");
  const open = await boxes.count();
  await page.keyboard.press("Escape");
  await expect(boxes).toHaveCount(open - 1);
  await expect(tile(page, "C1")).toHaveAttribute("aria-pressed", "true");
  await page
    .getByTestId("stage-inspector")
    .getByRole("tab", { name: /^Objects/ })
    .click();
  await selected(page, "C1");

  await page.locator('button[aria-haspopup="menu"]:visible').first().click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await selected(page, "C1");

  await page.keyboard.press("Shift+K");
  const apply = grid(page).getByRole("button", { name: /Agree with 2/ });
  await expect(apply).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(apply).toHaveCount(0);
  await selected(page, "C1");

  await bar(page)
    .getByRole("button", { name: /Stroma/ })
    .hover();
  await expect(page.getByTestId("stage-tip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("stage-tip")).toHaveCount(0);
  await nothingSelected(page);
  await expect(tile(page, "C1")).toHaveAttribute("data-decision", "agree");
  await page.keyboard.press("Escape");
  await expect(grid(page)).toHaveCount(0);
});

test("decision keys do nothing without a selection and an arrow goes on from the last cell", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/decisions")) {
      writes.push(request.url());
    }
  });
  await openCells(page);
  await tile(page, "C2").click();
  await selected(page, "C2");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Escape");
  await nothingSelected(page);
  for (const key of ["k", "x", "u", "1", "2", "3", "4", "Shift+N"]) await page.keyboard.press(key);
  await page.waitForTimeout(300);
  await nothingSelected(page);
  await expect(grid(page).locator('[data-decision="open"]')).toHaveCount(3);
  expect(writes).toEqual([]);

  await page.keyboard.press("ArrowRight");
  await selected(page, "C3");
  await page.keyboard.press("Escape");
  await nothingSelected(page);
  await page.keyboard.press("ArrowLeft");
  await selected(page, "C2");
  await page.keyboard.press("k");
  await expect(tile(page, "C2")).toHaveAttribute("data-decision", "agree");
});
