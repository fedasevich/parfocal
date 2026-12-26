import { expect, type Page, test } from "@playwright/test";
import type { Frame } from "../../golden-images/src/frame.ts";
import { captureScreenshot } from "../../golden-images/src/playwright.ts";
import { harnessUrl } from "./cdp.ts";
import type { ChannelsOpened } from "./page/channels-harness.ts";

const slide = { width: 1024, height: 768 };

const probeInSlide = { x: 500, y: 100 };

type Rgb = readonly [number, number, number];

async function openSlide(page: Page, file: string): Promise<ChannelsOpened> {
  await page.goto(harnessUrl("/app/channels.html"));
  await page.waitForFunction(() => window.channelsHarness !== undefined);
  return page.evaluate(
    (url) => window.channelsHarness.open(url, "ome-tiff"),
    harnessUrl(`/synthetic/${file}`),
  );
}

function average(frame: Frame, x: number, y: number): Rgb {
  const total: [number, number, number] = [0, 0, 0];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const at = ((y + dy) * frame.width + x + dx) * 4;
      for (const channel of [0, 1, 2] as const) total[channel] += frame.data[at + channel] ?? 0;
    }
  }
  return [total[0] / 25, total[1] / 25, total[2] / 25];
}

async function colourAtProbe(
  page: Page,
  display: readonly Record<string, unknown>[],
): Promise<Rgb> {
  const shown = await page.evaluate(
    (wanted) => window.channelsHarness.show(wanted as never),
    display,
  );
  expect(shown.errors).toEqual([]);
  const frame = await captureScreenshot(page.locator("#viewer canvas"));
  const left = (shown.canvas.width - slide.width * shown.scale) / 2;
  const top = (shown.canvas.height - slide.height * shown.scale) / 2;
  return average(
    frame,
    Math.round(left + probeInSlide.x * shown.scale),
    Math.round(top + probeInSlide.y * shown.scale),
  );
}

for (const [file, top] of [
  ["synthetic-channels-uint16.ome.tiff", 65_535],
  ["synthetic-channels-uint8.ome.tiff", 255],
] as const) {
  test(`Viv draws ${file} through its channel contrast limits`, async ({ page }) => {
    const opened = await openSlide(page, file);
    expect(opened.channels).toEqual(["DAPI", "FITC", "TRITC"]);
    expect(opened.dtype).toBe(top === 255 ? "Uint8" : "Uint16");
    const full = await colourAtProbe(page, []);
    const halved = await colourAtProbe(page, [{ contrast: [0, top / 2] }]);
    const offset = await colourAtProbe(page, [{ contrast: [top * 0.2, top] }]);
    const hidden = await colourAtProbe(page, [{ visible: false }]);
    const recoloured = await colourAtProbe(page, [{ color: [255, 255, 0] }]);
    const dapi = (probeInSlide.x / (slide.width - 1)) * 0.6;
    expect(Math.abs(full[2] - dapi * 255)).toBeLessThan(4);
    expect(halved[2] / full[2]).toBeGreaterThan(1.9);
    expect(halved[2] / full[2]).toBeLessThan(2.1);
    expect(halved[0]).toBeCloseTo(full[0], 0);
    expect(halved[1]).toBeCloseTo(full[1], 0);
    expect(Math.abs(offset[2] - ((dapi - 0.2) / 0.8) * 255)).toBeLessThan(4);
    expect(hidden[2]).toBe(0);
    expect(hidden[1]).toBeCloseTo(full[1], 0);
    expect(recoloured[0]).toBeGreaterThan(full[0] + 30);
    expect(recoloured[2]).toBeLessThan(full[2] / 4);
  });
}

test("the route draws the 16-bit fixture through worker channel reads and changes contrast within one frame", async ({
  page,
}) => {
  await page.goto(harnessUrl("/app/channels.html"));
  await page.waitForFunction(() => window.channelsHarness !== undefined);
  const opened = await page.evaluate(
    (url) => window.channelsHarness.openRoute(url, "ome-tiff"),
    harnessUrl("/synthetic/synthetic-channels-uint16.ome.tiff"),
  );
  expect(opened.dtype).toBe("Uint16");
  const fitted = await page.evaluate(() => window.channelsHarness.fitRoute([]));
  expect(fitted.errors).toEqual([]);
  const frame = await captureScreenshot(page.locator("#viewer canvas"));
  const left = (fitted.canvas.width - slide.width * fitted.scale) / 2;
  const top = (fitted.canvas.height - slide.height * fitted.scale) / 2;
  const at = (shot: Frame) =>
    average(
      shot,
      Math.round(left + probeInSlide.x * fitted.scale),
      Math.round(top + probeInSlide.y * fitted.scale),
    );
  const full = at(frame);
  const dapi = (probeInSlide.x / (slide.width - 1)) * 0.6;
  expect(Math.abs(full[2] - dapi * 255)).toBeLessThan(4);

  const timings = [];
  for (const limit of [0.5, 0.25, 0.75, 1]) {
    timings.push(
      await page.evaluate(
        (top16) => window.channelsHarness.changeContrast([{ contrast: [0, top16] }]),
        65_535 * limit,
      ),
    );
  }
  for (const timing of timings) {
    expect(timing.errors).toEqual([]);
    expect(timing.workerReads).toBe(0);
    expect(timing.frames).toBeLessThanOrEqual(2);
  }
  console.log(`contrast change ms ${timings.map((t) => t.milliseconds.toFixed(1)).join(" ")}`);

  await page.evaluate(() => window.channelsHarness.changeContrast([{ contrast: [0, 32_767] }]));
  const halved = at(await captureScreenshot(page.locator("#viewer canvas")));
  expect(halved[2] / full[2]).toBeGreaterThan(1.9);
  expect(halved[2] / full[2]).toBeLessThan(2.1);
});

for (const file of [
  "synthetic-channels-uint16.ome.tiff",
  "synthetic-channels-uint8.ome.tiff",
  "synthetic-mxif-uint16-be.ome.tiff",
]) {
  test(`brightness and contrast change the joined colours of ${file} without a new read`, async ({
    page,
  }) => {
    await page.goto(harnessUrl("/app/channels.html"));
    await page.waitForFunction(() => window.channelsHarness !== undefined);
    await page.evaluate(
      (url) => window.channelsHarness.openRoute(url, "ome-tiff"),
      harnessUrl(`/synthetic/${file}`),
    );
    const fitted = await page.evaluate(() => window.channelsHarness.fitRoute([]));
    expect(fitted.errors).toEqual([]);
    const plain = await captureScreenshot(page.locator("#viewer canvas"));
    const looks = [
      [0.6, 1],
      [1, 1.5],
      [1.2, 0.5],
    ] as const;
    for (const [brightness, contrast] of looks) {
      const timing = await page.evaluate(([b, c]) => window.channelsHarness.changeLook(b, c), [
        brightness,
        contrast,
      ] as const);
      expect(timing.errors).toEqual([]);
      expect(timing.workerReads).toBe(0);
      const seen = await captureScreenshot(page.locator("#viewer canvas"));
      const centre = { x: Math.round(plain.width / 2), y: Math.round(plain.height / 2) };
      let wrong = 0;
      let checked = 0;
      for (let dy = -60; dy < 60; dy += 3) {
        for (let dx = -60; dx < 60; dx += 3) {
          const at = ((centre.y + dy) * plain.width + centre.x + dx) * 4;
          for (const channel of [0, 1, 2]) {
            const before = plain.data[at + channel] ?? 0;
            const wanted = before * brightness * contrast + 127.5 * (1 - contrast);
            const off = Math.abs(
              Math.min(255, Math.max(0, wanted)) - (seen.data[at + channel] ?? 0),
            );
            checked += 1;
            if (off > 1.5) wrong += 1;
          }
        }
      }
      expect(checked).toBe(4800);
      expect(wrong).toBe(0);
    }
  });
}
