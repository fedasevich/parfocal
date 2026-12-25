import { expect, type Page, test } from "./a11y.ts";
import { openLiveObjects } from "./live-viewer.ts";

const pulseOf = (page: Page) =>
  page
    .getByTestId("next-found")
    .locator("[data-slot=skeleton]")
    .evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        name: style.animationName,
        duration: style.animationDuration,
        running: node.getAnimations().some((animation) => animation.playState === "running"),
      };
    });

test("the skeleton pulses on the motion tokens and stands still under reduced motion", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openLiveObjects(page, "&issue=running", "attached");
  await expect(page.getByTestId("next-found")).toBeVisible({ timeout: 30_000 });
  expect(await pulseOf(page)).toEqual({ name: "pulse", duration: "2s", running: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await pulseOf(page)).toMatchObject({ running: false });
});
