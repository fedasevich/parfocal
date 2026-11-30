import { defaultCameraProfile, wheelEventOctaves } from "@parfocal/viewer-engine";
import { expect, type Page, test } from "./a11y.ts";
import { comparePane, openCompare } from "./compare-open.ts";

const scaleOf = async (page: Page) => {
  const camera = await comparePane(page, "right")
    .locator('[data-slot="slide-still"]')
    .getAttribute("data-camera");
  return Number((camera ?? "").split(",")[2]);
};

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
