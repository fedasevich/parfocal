import { chromium, expect, type Page, test } from "@playwright/test";
import { fixtureAvailability } from "../../golden-images/render/viv-harness.ts";
import { cmu1TissueCentre } from "../../golden-images/render/viv-scenes.ts";
import { harnessUrl } from "./cdp.ts";

const availability = fixtureAvailability("CMU-1.svs");

const frameMs = 1000 / 60;

async function fadeFrames(page: Page): Promise<number[]> {
  await page.goto(harnessUrl("/app/lifecycle.html"));
  await page.waitForFunction(() => window.lifecycleHarness !== undefined);
  await page.evaluate((slide) => window.lifecycleHarness.open(slide), {
    url: harnessUrl("/cache/CMU-1.svs"),
    formatId: "aperio-svs" as const,
    workers: 6,
    magnification: 10,
    sleepWhenIdle: true,
    fadeFrameMs: frameMs,
    ...cmu1TissueCentre,
  });
  await page.evaluate(() => window.lifecycleHarness.settle(60_000));
  return page.evaluate(() => window.lifecycleHarness.fadeFrames());
}

test.beforeEach(() => {
  test.skip(
    availability.status === "missing" && !availability.required,
    availability.status === "missing" ? availability.message : "",
  );
});

test("tiles fade in over several drawn frames on a graphics card", async () => {
  test.skip(process.platform !== "darwin", "the test machines have no graphics card");
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const frames = await fadeFrames(page);
  await browser.close();
  const longest = Math.max(0, ...frames);
  console.log(`frames drawn while one tile faded in: ${longest}, of ${frames.length} tiles`);
  expect(longest).toBeGreaterThanOrEqual(4);
});
