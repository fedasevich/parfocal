import { expect, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const words = "Check this border with a second expert";

const label = (page: Page) => page.getByTestId("text-shape");

async function boxOf(page: Page) {
  const box = await label(page).boundingBox();
  if (box === null) throw new Error("the label is not on screen");
  return { ...box, end: box.x + box.width - 5, middle: box.y + box.height / 2 };
}

async function placeLabel(page: Page, at: [number, number] = [300, 260]) {
  await page.goto(`/projects/${p07}/slides/00000000-0000-4000-8005-000000000005`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
  await switchToAnnotate(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await cameraAtRest(page);
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
  await page.keyboard.press("t");
  await page.mouse.click(box.x + at[0], box.y + at[1]);
  await page.keyboard.type(words);
  await page.keyboard.press("Enter");
  await expect(label(page)).toHaveCount(1);
  await page.keyboard.press("v");
  await expect(stage).toHaveAttribute("data-tool", "select");
  return box;
}

async function dragFrom(page: Page, from: { x: number; y: number }, by: [number, number]) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by[0] / 2, from.y + by[1] / 2);
  await page.mouse.move(from.x + by[0], from.y + by[1], { steps: 4 });
  await page.mouse.up();
}

test("a label shows hover and selection, and moves by its last letter at two zooms", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await placeLabel(page);
  const before = await boxOf(page);
  await page.mouse.move(before.x + 40, before.y - 60);
  await expect(label(page)).not.toHaveAttribute("data-aimed", "true");
  await page.mouse.move(before.end, before.middle);
  await expect(label(page)).toHaveAttribute("data-aimed", "true");
  await expect(page.getByTestId("slide-host")).toHaveCSS("cursor", "move");
  await page.mouse.click(before.end, before.middle);
  await expect(label(page)).toHaveAttribute("data-selected", "true");
  await expect(label(page)).not.toHaveCSS("box-shadow", "none");

  await dragFrom(page, { x: before.end, y: before.middle }, [60, 80]);
  const moved = await boxOf(page);
  expect(moved.x - before.x).toBeCloseTo(60, -1);
  expect(moved.y - before.y).toBeCloseTo(80, -1);

  await page.mouse.move(moved.x + 60, moved.middle);
  await page.mouse.wheel(0, -400);
  await cameraAtRest(page);
  const near = await boxOf(page);
  await dragFrom(page, { x: near.end, y: near.middle }, [-70, 40]);
  const after = await boxOf(page);
  expect(after.x - near.x).toBeCloseTo(-70, -1);
  expect(after.y - near.y).toBeCloseTo(40, -1);

  await page.keyboard.press("Control+z");
  await expect.poll(async () => Math.round((await boxOf(page)).x - near.x)).toBe(0);
});

test("arrow keys nudge a label, Enter and a double click edit it, Delete removes it and undo brings each back", async ({
  page,
}) => {
  await placeLabel(page);
  const start = await boxOf(page);
  await page.mouse.click(start.end, start.middle);
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(async () => Math.round((await boxOf(page)).x - start.x)).toBe(10);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => Math.round((await boxOf(page)).x - start.x)).toBe(0);

  const draft = page.getByTestId("text-draft");
  await page.keyboard.press("Enter");
  await expect(draft).toHaveValue(words);
  await draft.fill("Fold");
  await page.keyboard.press("Enter");
  await expect(label(page)).toHaveText("Fold");
  const short = await boxOf(page);
  await page.mouse.dblclick(short.end, short.middle);
  await expect(draft).toHaveValue("Fold");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await expect(label(page)).toHaveText(words);
  await page.keyboard.press("Delete");
  await expect(label(page)).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(label(page)).toHaveCount(1);
});

test("a locked label says why it stays", async ({ page }) => {
  await placeLabel(page);
  const start = await boxOf(page);
  await page.getByRole("tab", { name: "Display" }).click();
  const tree = page.getByTestId("layers-tree");
  await tree
    .locator('[data-key^="c:"]')
    .last()
    .getByRole("button", { name: /^Expand / })
    .click();
  const row = tree.locator('[data-kind="shape"]').last();
  await row.hover();
  await row.getByRole("button", { name: /^Lock/ }).click();
  await expect(label(page)).toHaveAttribute("data-locked", "true");
  await page.mouse.move(start.end, start.middle);
  await expect(page.getByTestId("slide-host")).toHaveCSS("cursor", "not-allowed");
  await dragFrom(page, { x: start.end, y: start.middle }, [60, 60]);
  await expect(page.getByText(/^This label is locked/)).toBeVisible();
  expect(Math.round((await boxOf(page)).x - start.x)).toBe(0);
});

test("a moved label is still in its new place after a reload", async ({ page }) => {
  await placeLabel(page);
  const start = await boxOf(page);
  await dragFrom(page, { x: start.end, y: start.middle }, [80, 60]);
  const moved = await boxOf(page);
  expect(moved.x - start.x).toBeCloseTo(80, -1);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-unsaved", "0", { timeout: 15_000 });
  await page.reload();
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
  await cameraAtRest(page);
  await expect(label(page)).toHaveCount(1);
  await expect.poll(async () => Math.round((await boxOf(page)).x - moved.x)).toBe(0);
  expect(Math.round((await boxOf(page)).y - moved.y)).toBe(0);
});

test("a point marker, an arrow and a ruler show their selection and move", async ({ page }) => {
  const box = await placeLabel(page);
  const ring = page.getByTestId("select-outline");
  const drags: [string, string][] = [
    ["Shift+L", "arrow"],
    ["l", "ruler"],
  ];
  for (const [index, [key]] of drags.entries()) {
    await page.keyboard.press(key);
    await dragFrom(page, { x: box.x + 300, y: box.y + 400 + index * 60 }, [120, 0]);
    await page.keyboard.press("v");
    await page.mouse.click(box.x + 360, box.y + 400 + index * 60);
    await expect(ring.locator("path")).toHaveCount(2);
    const from = await ring.boundingBox();
    await dragFrom(page, { x: box.x + 360, y: box.y + 400 + index * 60 }, [30, 20]);
    await expect
      .poll(async () => Math.round(((await ring.boundingBox())?.x ?? 0) - (from?.x ?? 0)))
      .toBe(30);
  }
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 600, box.y + 300);
  await page.keyboard.press("v");
  await page.mouse.click(box.x + 600, box.y + 300);
  await expect(ring.locator("circle")).toHaveCount(2);
  const from = await ring.boundingBox();
  await dragFrom(page, { x: box.x + 600, y: box.y + 300 }, [40, 0]);
  await expect
    .poll(async () => Math.round(((await ring.boundingBox())?.x ?? 0) - (from?.x ?? 0)))
    .toBe(40);
});

test.describe("by touch", () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 1000 } });

  test("a tap selects a label, a finger drags it and a double tap edits it", async ({ page }) => {
    await placeLabel(page);
    const start = await boxOf(page);
    await page.touchscreen.tap(start.end, start.middle);
    await expect(label(page)).toHaveAttribute("data-selected", "true");
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x === undefined || y === undefined ? [] : [{ x, y }],
      });
    await page.waitForTimeout(500);
    await touch("touchStart", start.end, start.middle);
    for (let step = 1; step <= 5; step += 1) {
      await touch("touchMove", start.end + step * 10, start.middle + step * 12);
    }
    await touch("touchEnd");
    const moved = await boxOf(page);
    expect(moved.x - start.x).toBeCloseTo(50, -1);
    expect(moved.y - start.y).toBeCloseTo(60, -1);
    await page.waitForTimeout(500);
    await page.touchscreen.tap(moved.end, moved.middle);
    await page.touchscreen.tap(moved.end, moved.middle);
    await expect(page.getByTestId("text-draft")).toHaveValue(words);
  });
});
