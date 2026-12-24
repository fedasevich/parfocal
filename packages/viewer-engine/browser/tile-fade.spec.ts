import { chromium, expect, type Page, test } from "@playwright/test";
import { fixtureAvailability } from "../../golden-images/render/viv-harness.ts";
import { cmu1TissueCentre } from "../../golden-images/render/viv-scenes.ts";
import { harnessUrl } from "./cdp.ts";

const availability = fixtureAvailability("CMU-1.svs");

async function openCountingDraws(page: Page): Promise<number[]> {
  await page.addInitScript(() => {
    const times: number[] = [];
    Object.assign(window, { drawTimes: times });
    const context = WebGL2RenderingContext.prototype as unknown as Record<
      string,
      (...args: unknown[]) => void
    >;
    for (const name of ["drawArrays", "drawArraysInstanced", "drawElements"]) {
      const draw = context[name];
      context[name] = function (...args) {
        times.push(performance.now());
        draw?.apply(this, args);
      };
    }
  });
  await page.goto(harnessUrl("/app/lifecycle.html"));
  await page.waitForFunction(() => window.lifecycleHarness !== undefined);
  await page.evaluate((slide) => window.lifecycleHarness.open(slide), {
    url: harnessUrl("/cache/CMU-1.svs"),
    formatId: "aperio-svs" as const,
    workers: 6,
    magnification: 10,
    sleepWhenIdle: true,
    ...cmu1TissueCentre,
  });
  await page.evaluate(() => window.lifecycleHarness.settle(60_000));
  const times = await page.evaluate(() => (window as unknown as { drawTimes: number[] }).drawTimes);
  return times.filter((time, index) => index === 0 || time - (times[index - 1] ?? 0) > 6);
}

test.beforeEach(() => {
  test.skip(
    availability.status === "missing" && !availability.required,
    availability.status === "missing" ? availability.message : "",
  );
});

test("the last tiles fade in over several drawn frames on a graphics card", async () => {
  test.skip(process.platform !== "darwin", "the test machines have no graphics card");
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const frames = await openCountingDraws(page);
  await browser.close();
  const end = frames.at(-1) ?? 0;
  const during = frames.filter((time) => end - time > 0 && end - time < 200);
  console.log(`frames drawn in the last 200 ms of the fade: ${during.length}`);
  expect(during.length).toBeGreaterThanOrEqual(4);
});
