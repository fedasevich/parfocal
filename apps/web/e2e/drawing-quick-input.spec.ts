import type { Route } from "@playwright/test";
import { expect, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const withResults = "00000000-0000-4000-8005-000000000005";

test.use({ viewport: { width: 1440, height: 900 } });

async function openBrush(page: Page, onChunk: (route: Route) => Promise<void>) {
  await page.context().route(/\/assets\/dist-[^/]*\.js/, async (route) => {
    const code = await (await route.fetch()).text();
    await (code.includes("inflatePaths") ? onChunk(route) : route.continue());
  });
  await page.goto(`/projects/${p07}/slides/${withResults}`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  await switchToAnnotate(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await page.keyboard.press("b");
  await expect(stage).toHaveAttribute("data-tool", "brush");
  const box = await stage.boundingBox();
  if (box === null) throw new Error("The stage has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function stroke(page: Page, x: number, y: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 80, y, { steps: 5 });
  await page.mouse.up();
}

test("two strokes painted before the brush has loaded are both kept", async ({ page }) => {
  let free = () => {};
  const loaded = new Promise<void>((resolve) => {
    free = resolve;
  });
  const centre = await openBrush(page, async (route) => {
    await loaded;
    await route.continue();
  });
  await stroke(page, centre.x - 40, centre.y - 100);
  await stroke(page, centre.x - 40, centre.y + 60);
  await expect(page.getByTestId("brush-map")).toHaveCount(0);
  free();
  await expect(page.getByTestId("brush-map")).toHaveAttribute("d", /M[^M]*M/);
});

test("a stroke says so when the brush cannot be loaded", async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("parfocal.stale-chunk-reload", String(Date.now())),
  );
  const centre = await openBrush(page, (route) => route.abort());
  await stroke(page, centre.x - 40, centre.y);
  await expect(page.getByText("The brush could not be loaded.")).toBeVisible();
});

async function openCell(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/ai-changes")) {
      sent.push(request.url());
    }
  });
  await page.goto(`/projects/${p07}/slides/${withResults}?task=${annotateTask}&as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 40_000,
  });
  await expect(page.getByTestId("ai-object")).toHaveCount(6);
  await page.keyboard.press("v");
  await page
    .getByTestId("task-object")
    .filter({ hasText: /^C1(?!\d)/ })
    .click();
  const cell = page.locator('[data-testid="ai-object"][data-object="C1"]');
  await expect(cell).toHaveAttribute("data-selected", "true");
  let last = await cell.boundingBox();
  await expect(async () => {
    const box = await cell.boundingBox();
    const still = box !== null && last !== null && Math.abs(box.x - last.x) < 0.5;
    last = box;
    expect(still).toBe(true);
  }).toPass({ intervals: [200] });
  if (last === null) throw new Error("The cell is not on screen");
  const at: { x: number; y: number; width: number; height: number } = last;
  return { cell, sent, x: at.x + at.width / 2, y: at.y + at.height / 2 };
}

const pointsOf = (page: Page) =>
  page.locator('[data-testid="ai-object"][data-object="C1"]').getAttribute("points");

test("Escape in the middle of a drag leaves an AI cell where it was", async ({ page }) => {
  const { cell, sent, x, y } = await openCell(page);
  const before = await pointsOf(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 20, { steps: 5 });
  await expect.poll(() => pointsOf(page)).not.toBe(before);
  await page.keyboard.press("Escape");
  await page.mouse.move(x + 60, y + 20, { steps: 3 });
  await page.mouse.up();
  expect(await pointsOf(page)).toBe(before);
  await expect(cell).toHaveAttribute("data-selected", "true");
  expect(sent).toHaveLength(0);
});

test("Space and a drag over an AI cell move the view and not the cell", async ({ page }) => {
  const { cell, x, y } = await openCell(page);
  const before = await pointsOf(page);
  const start = await cell.boundingBox();
  await page.mouse.move(x, y);
  await page.keyboard.down(" ");
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 30, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up(" ");
  expect(await pointsOf(page)).toBe(before);
  await expect
    .poll(async () => ((await cell.boundingBox())?.x ?? 0) - (start?.x ?? 0))
    .toBeGreaterThan(30);
  expect(await pointsOf(page)).toBe(before);
});

async function fire(
  page: Page,
  at: { x: number; y: number },
  steps: readonly (readonly [string, number, number])[],
  pointerType: string,
) {
  await page.evaluate(
    ([where, list, kind]) => {
      const node = document.elementFromPoint(where.x, where.y);
      for (const [type, id, dx] of list) {
        node?.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: id,
            pointerType: kind,
            button: type === "pointermove" ? -1 : 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: where.x + dx,
            clientY: where.y,
          }),
        );
      }
    },
    [at, steps, pointerType] as const,
  );
}

test("a finger that starts on the picked AI cell does not move the cell", async ({ page }) => {
  const { sent, x, y } = await openCell(page);
  const before = await pointsOf(page);
  await fire(
    page,
    { x, y },
    [
      ["pointerdown", 5, 0],
      ["pointermove", 5, 20],
      ["pointermove", 5, 40],
      ["pointerup", 5, 40],
    ],
    "touch",
  );
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
  expect(await pointsOf(page)).toBe(before);
  expect(sent).toHaveLength(0);
});

test("another pointer does not end the drag of an AI cell", async ({ page }) => {
  const { sent, x, y } = await openCell(page);
  await fire(
    page,
    { x, y },
    [
      ["pointerdown", 5, 0],
      ["pointermove", 5, 20],
      ["pointerup", 6, 20],
      ["pointermove", 5, 40],
    ],
    "pen",
  );
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
  expect(sent).toHaveLength(0);
  await fire(page, { x, y }, [["pointerup", 5, 40]], "pen");
  await expect.poll(() => sent.length).toBe(1);
});

test("Enter on a focused button presses it and does not open the cell for editing", async ({
  page,
}) => {
  await openCell(page);
  await page.getByTestId("split-merge").getByRole("button", { name: "Split", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-testid="brush-layer"][data-cut="true"]')).toBeVisible();
});
