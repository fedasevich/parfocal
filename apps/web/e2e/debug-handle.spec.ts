import type {} from "../src/debug-handle.ts";
import { expect, test } from "./a11y.ts";
import { openLiveObjects } from "./live-viewer.ts";

test("the debug handle reads and moves the viewer camera", async ({ page }) => {
  await openLiveObjects(page, "&x=0.25&y=0.75&z=6");
  const camera = () => page.evaluate(() => window.__parfocal?.getCamera?.() ?? null);
  await expect.poll(async () => Math.round((await camera())?.x ?? 0)).toBe(256);
  expect(Math.round((await camera())?.y ?? 0)).toBe(576);
  const moved = { x: 512, y: 192, scale: 4 };
  await page.evaluate((next) => window.__parfocal?.setCamera?.(next), moved);
  await expect.poll(camera).toEqual(moved);
  await expect(page.getByTestId("slide-host")).toHaveAttribute(
    "data-camera",
    /^512\.000,192\.000,2/,
  );
});

test("the developer drawer names the debug handle", async ({ page }) => {
  await page.goto("/developer?section=ref");
  await expect(page.getByText("window.__parfocal", { exact: true })).toBeVisible();
  await expect(page.getByText("window.__wsi")).toHaveCount(0);
  expect(await page.evaluate(() => typeof window.__parfocal)).toBe("object");
});
