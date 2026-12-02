import { defaultCameraProfile, wheelEventOctaves } from "@parfocal/viewer-engine";
import { expect, type Locator, type Page, test } from "./a11y.ts";
import { comparePane, openCompare } from "./compare-open.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const scaleOf = async (page: Page) => {
  const camera = await comparePane(page, "right")
    .locator('[data-slot="slide-still"]')
    .getAttribute("data-camera");
  return Number((camera ?? "").split(",")[2]);
};

const paneOctaves = async (page: Page) => Math.log2(await scaleOf(page));

const singleOctaves = async (page: Page) => {
  const camera = await page.getByTestId("slide-host").getAttribute("data-camera");
  return Number((camera ?? "").split(",")[2]);
};

async function settled(page: Page, read: (page: Page) => Promise<number>) {
  let last = await read(page);
  await expect
    .poll(async () => {
      await page.waitForTimeout(200);
      const now = await read(page);
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return last;
}

type WheelStep = { readonly deltaY: number; readonly pinch: boolean };

const notch: WheelStep = { deltaY: -100, pinch: false };
const pinch: WheelStep = { deltaY: -10, pinch: true };

async function octavesOfStep(
  page: Page,
  over: Locator,
  read: (page: Page) => Promise<number>,
  step: WheelStep,
) {
  const box = await over.boundingBox();
  if (box === null) throw new Error("nothing to wheel over");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await settled(page, read);
  if (step.pinch) await page.keyboard.down("Control");
  await page.mouse.wheel(0, step.deltaY);
  if (step.pinch) await page.keyboard.up("Control");
  await expect.poll(() => read(page)).not.toBe(before);
  return (await settled(page, read)) - before;
}

async function compareSteps(page: Page) {
  await openCompare(page);
  const pane = comparePane(page, "right");
  await expect(pane.locator('[data-slot="slide-still"]')).toBeVisible();
  return {
    notch: await octavesOfStep(page, pane, paneOctaves, notch),
    pinch: await octavesOfStep(page, pane, paneOctaves, pinch),
  };
}

async function singleSteps(page: Page) {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page
    .getByTestId("slide-row")
    .filter({ hasText: "tumor_044" })
    .getByRole("button", { name: "Open" })
    .click();
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  return {
    notch: await octavesOfStep(page, stage, singleOctaves, notch),
    pinch: await octavesOfStep(page, stage, singleOctaves, pinch),
  };
}

test("one wheel notch zooms a compare pane by one engine step", async ({ page }) => {
  test.setTimeout(90_000);
  await openCompare(page);
  const pane = comparePane(page, "right");
  await expect(pane.locator('[data-slot="slide-still"]')).toBeVisible();
  const before = await scaleOf(page);
  const box = await pane.boundingBox();
  if (box === null) throw new Error("the right pane has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -100);
  const step = wheelEventOctaves(
    { deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: false, metaKey: false },
    defaultCameraProfile,
  ).octaves;
  await expect.poll(async () => Math.log2((await scaleOf(page)) / before)).toBeCloseTo(step, 2);
});

test("a wheel notch and a pinch zoom a compare pane as much as the single viewer", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const single = await singleSteps(page);
  const compare = await compareSteps(page);
  expect(single.notch).toBeGreaterThan(0);
  expect(single.pinch).toBeGreaterThan(0);
  expect(compare.notch).toBeCloseTo(single.notch, 2);
  expect(compare.pinch).toBeCloseTo(single.pinch, 2);
});
