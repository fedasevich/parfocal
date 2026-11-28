import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

test.use({ viewport: { width: 1440, height: 900 } });

const cameraOf = async (page: Page) => {
  const raw = (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "0,0,0";
  const [x = 0, y = 0, zoom = 0] = raw.split(",").map(Number);
  return { x, y, zoom };
};

async function settled(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await cameraOf(page));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return cameraOf(page);
}

async function openCell(page: Page) {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=guided&object=C2`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await expect(panel).toHaveAttribute("data-current", "C2");
  return panel;
}

const wheel = async (page: Page, delta: number, times: number) => {
  const box = await page.getByTestId("slide-stage").boundingBox();
  await page.mouse.move((box?.x ?? 0) + 300, (box?.y ?? 0) + 300);
  for (let step = 0; step < times; step += 1) {
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(40);
  }
};

const answer = async (page: Page, panel: ReturnType<Page["getByTestId"]>) => {
  const before = (await panel.getAttribute("data-current")) ?? "";
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press("k");
  await expect(panel).not.toHaveAttribute("data-current", before);
};

test("the next cell opens at the zoom the reviewer chose, centred", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openCell(page);
  const framed = await settled(page);
  await wheel(page, -60, 4);
  const mine = await settled(page);
  expect(mine.zoom).toBeGreaterThan(framed.zoom + 0.1);

  await answer(page, panel);
  const next = await settled(page);
  expect(next.zoom).toBeCloseTo(mine.zoom, 3);
  expect(Math.hypot(next.x - mine.x, next.y - mine.y)).toBeGreaterThan(1);
});

test("the Whole slide view is left by framing the next cell", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openCell(page);
  const framed = await settled(page);
  await wheel(page, -60, 4);
  await page.getByTestId("stage-guided-view").getByRole("button", { name: "Whole slide" }).click();
  await settled(page);
  await answer(page, panel);
  const next = await settled(page);
  expect(next.zoom).toBeCloseTo(framed.zoom, 1);
});

test("an object too large for the kept zoom is framed as before", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openCell(page);
  const framed = await settled(page);
  await wheel(page, -60, 40);
  const mine = await settled(page);
  expect(mine.zoom).toBeGreaterThan(framed.zoom + 0.1);
  await answer(page, panel);
  const next = await settled(page);
  expect(next.zoom).toBeLessThan(mine.zoom - 0.1);
});

test("turning Keep my zoom off restores the framing of every cell", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openCell(page);
  const framed = await settled(page);
  await page.getByRole("tab", { name: "Display" }).click();
  const keep = page.getByRole("switch", { name: /Keep my zoom on the next object/ });
  await expect(keep).toBeChecked();
  await keep.click();
  await expect(keep).not.toBeChecked();
  await page.getByRole("tab", { name: "Review" }).click();
  await wheel(page, -60, 4);
  await settled(page);

  await answer(page, panel);
  const next = await settled(page);
  expect(next.zoom).toBeCloseTo(framed.zoom, 1);
});
