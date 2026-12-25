import { expect, type Page, test } from "./a11y.ts";
import { liveSlide, liveTask, liveUrl, openLiveObjects } from "./live-viewer.ts";
import { countDraws, drawsSoFar } from "./react-draws.ts";

const stage = (page: Page) => page.getByTestId("slide-stage");

async function cameraOf(page: Page) {
  const value = (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "";
  return value.split(",").map(Number);
}

async function restingCamera(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = (await cameraOf(page)).join();
      const same = now !== "" && now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return last.split(",").map(Number);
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
  await openLiveObjects(page, "&x=0.3&y=0.4&z=64");
  const opened = await restingCamera(page);
  const entries = await page.evaluate(() => history.length);
  await dragStage(page, { x: -180, y: -90 });
  await expect.poll(() => placeIn(page)).not.toBe("0.3");
  const moved = await restingCamera(page);
  expect(Math.abs((moved[0] ?? 0) - (opened[0] ?? 0))).toBeGreaterThan(20);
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

test("keeping the place draws nothing in React and sends nothing per move", async ({ page }) => {
  await countDraws(page);
  await openLiveObjects(page, "&x=0.3&y=0.4&z=4");
  await restingCamera(page);
  await expect.poll(() => savedPlace(page)).toBe(0.3);
  await dragStage(page, { x: -180, y: -90 });
  await restingCamera(page);
  const drawn = await drawsSoFar(page);
  expect(drawn).toBeGreaterThan(0);
  await expect.poll(() => placeIn(page)).not.toBe("0.3");
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  expect(await drawsSoFar(page)).toBe(drawn);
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
