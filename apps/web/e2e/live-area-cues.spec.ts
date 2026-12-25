import { expect, type Page, test } from "./a11y.ts";
import { liveProject, liveSlide, openLiveObjects } from "./live-viewer.ts";
import { countDraws, drawsSoFar } from "./react-draws.ts";

const cue = (page: Page, side: "back" | "next") =>
  page.locator(`[data-testid="edge-cues"] [data-cue="${side}"]`);

test("the cues at the edge name the previous and next area with the distance and fly there", async ({
  page,
}) => {
  await page.goto(`/projects/${liveProject}/slides/${liveSlide}?as=DH`);
  await expect(page.getByTestId("area-nav")).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("]");
  await expect(page.getByTestId("area-visits")).toHaveAttribute("data-current", /.+/);
  await page.keyboard.press("]");
  const next = cue(page, "next");
  const back = cue(page, "back");
  await expect(next).toBeVisible();
  await expect(next).toContainText(/Next: T\d+.*\d mm/);
  await expect(back).toContainText(/Previous: T\d+.*\d mm/);
  const aim = await back.getAttribute("data-object");
  await back.click();
  await expect(page.getByTestId("area-visits")).toHaveAttribute("data-current", aim ?? "");
  await expect(cue(page, "back")).toHaveCount(0);
});

test("the map fades while the pointer is near it and clears again beyond", async ({ page }) => {
  await countDraws(page);
  await openLiveObjects(page, "&x=0.5&y=0.5&z=6");
  const map = page.getByTestId("stage-minimap");
  await expect(map).toBeVisible();
  await expect(async () => {
    const box = await map.boundingBox();
    if (box === null) throw new Error("the minimap has no box");
    const left = box.x > 200;
    const x = left ? box.x : box.x + box.width;
    const away = left ? -1 : 1;
    await page.mouse.move(x + away * 30, box.y + box.height / 2, { steps: 3 });
    await expect(map).toHaveAttribute("data-faded", "true", { timeout: 1000 });
    const drawn = await drawsSoFar(page);
    await page.mouse.move(x + away * 24, box.y + box.height / 2, { steps: 5 });
    expect(await drawsSoFar(page)).toBe(drawn);
    await page.mouse.move(x + away * 90, box.y + box.height / 2, { steps: 3 });
    await expect(map).not.toHaveAttribute("data-faded", "true", { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
});

for (const viewport of [
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
]) {
  test(`the slide name is whole on a tablet of ${viewport.width} px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openLiveObjects(page, "", "attached");
    const name = page.getByTestId("slide-picker").locator("b");
    await expect(name).toHaveText(/A1/);
    const cut = () => name.evaluate((node) => node.scrollWidth - node.clientWidth);
    await expect.poll(cut).toBeLessThanOrEqual(0);
    const bar = page.getByTestId("live-top-bar");
    expect(await bar.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
      0,
    );
  });
}
