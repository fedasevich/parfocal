import { expect, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";
import { liveSlide, liveTask, liveUrl, openLiveObjects } from "./live-viewer.ts";
import { countDraws, drawsSoFar } from "./react-draws.ts";

const stage = (page: Page) => page.getByTestId("slide-stage");

async function cameraOf(page: Page) {
  const value = (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "";
  return value.split(",").map(Number);
}

async function restingCamera(page: Page) {
  await expect(page.getByTestId("slide-host")).toHaveAttribute("data-camera", /\d/);
  await cameraAtRest(page);
  return cameraOf(page);
}

async function dragStage(page: Page, by: { x: number; y: number }) {
  const box = await stage(page).boundingBox();
  if (box === null) throw new Error("the stage has no box");
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.keyboard.down("Space");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up("Space");
}

const placeIn = (page: Page) => new URL(page.url()).searchParams.get("x");

const savedPlace = (page: Page) =>
  page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("parfocal.fake.resume") ?? "{}") as {
      camera?: { x: number } | null;
    };
    return saved.camera?.x ?? null;
  });

async function expectCamera(page: Page, wanted: number[]) {
  await expect
    .poll(async () => {
      const now = await cameraOf(page);
      return Math.max(...wanted.map((value, index) => Math.abs((now[index] ?? 0) - value)));
    })
    .toBeLessThan(2);
}

test("a reload and Continue return to the place the person moved to", async ({ page }) => {
  await openLiveObjects(page, "&x=0.3&y=0.4&z=32");
  const opened = await restingCamera(page);
  const entries = await page.evaluate(() => history.length);
  await dragStage(page, { x: -180, y: -90 });
  await expect.poll(() => placeIn(page)).not.toBe("0.3");
  const moved = await restingCamera(page);
  expect(Math.abs((moved[0] ?? 0) - (opened[0] ?? 0))).toBeGreaterThan(10);
  expect(await page.evaluate(() => history.length)).toBe(entries);

  await page.reload();
  await expect(stage(page)).toHaveAttribute("data-state", "ready", { timeout: 25_000 });
  await expectCamera(page, moved);

  await expect.poll(() => savedPlace(page)).toBe(Number(placeIn(page)));
  await page.goto("/");
  await page.getByRole("button", { name: "Continue ↵" }).click();
  await expect(stage(page)).toHaveAttribute("data-state", "ready", { timeout: 25_000 });
  await expectCamera(page, moved);
});

const drawsWhilePlaceIsKept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done, fail) => {
        const draws = () => (window as unknown as { reactDraws?: number }).reactDraws ?? 0;
        const place = () => new URLSearchParams(window.location.search).get("x");
        const opened = place();
        const started = performance.now();
        let before = draws();
        const look = () => {
          if (place() !== opened) {
            requestAnimationFrame(() => requestAnimationFrame(() => done(draws() - before)));
            return;
          }
          if (performance.now() - started > 8000) {
            fail(new Error("the place was not kept"));
            return;
          }
          before = draws();
          requestAnimationFrame(look);
        };
        look();
      }),
  );

test("keeping the place draws nothing in React and sends nothing per move", async ({ page }) => {
  await countDraws(page);
  await openLiveObjects(page, "&x=0.3&y=0.4&z=4");
  await restingCamera(page);
  await expect.poll(() => savedPlace(page)).toBe(0.3);
  let side = -1;
  await expect(async () => {
    const drawn = drawsWhilePlaceIsKept(page);
    await dragStage(page, { x: 180 * side, y: 90 * side });
    side = -side;
    expect(await drawn).toBe(0);
  }).toPass({ timeout: 20_000 });
  expect(await drawsSoFar(page)).toBeGreaterThan(0);
  expect(await savedPlace(page)).toBe(0.3);
});

for (const mode of ["review", "guided"] as const) {
  test(`an address with an object and a place opens at the place in ${mode}`, async ({ page }) => {
    await page.goto(liveUrl(mode, "&x=0.3&y=0.4&z=4"));
    await expect(stage(page)).toHaveAttribute("data-state", "ready", { timeout: 25_000 });
    const place = await restingCamera(page);
    await page.goto(liveUrl(mode, "&object=T3&x=0.3&y=0.4&z=4"));
    await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-current", "T3", {
      timeout: 25_000,
    });
    await restingCamera(page);
    await expectCamera(page, place);
    expect(page.url()).toContain(liveSlide);
    expect(page.url()).toContain(liveTask);
  });
}

test("Q and E return to the view a slide was left at, and a shared place still wins", async ({
  page,
}) => {
  await openLiveObjects(page, "&x=0.3&y=0.4&z=4");
  await restingCamera(page);
  await dragStage(page, { x: -180, y: -90 });
  await expect.poll(() => placeIn(page)).not.toBe("0.3");
  const left = await restingCamera(page);
  const step = async (key: string, away: boolean) => {
    await page.keyboard.press(key);
    await expect
      .poll(() => new URL(page.url()).pathname.endsWith(`/slides/${liveSlide}`))
      .toBe(!away);
    await expect(stage(page)).toHaveAttribute("data-state", "ready", { timeout: 25_000 });
  };
  await step("e", true);
  await step("q", false);
  await expectCamera(page, left);

  await openLiveObjects(page, "&x=0.6&y=0.6&z=4");
  const shared = await restingCamera(page);
  expect(Math.abs((shared[0] ?? 0) - (left[0] ?? 0))).toBeGreaterThan(20);
});
