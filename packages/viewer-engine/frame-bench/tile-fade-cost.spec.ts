import { fileURLToPath } from "node:url";
import { fixturesDir } from "@parfocal/test-fixtures";
import { expect, type Page, test } from "@playwright/test";
import { crossOriginIsolated } from "../browser/global-setup.ts";
import { serve } from "../test/pixel-source/serve.ts";
import type { FrameSample } from "./page/tile-fade-bench-harness.ts";

const outRoot = fileURLToPath(new URL("../node_modules/.cache/tile-fade", import.meta.url));
const builds = (process.env["FADE_BUILDS"] ?? "before,after").split(",");
const rounds = Number(process.env["FADE_ROUNDS"] ?? 3);
const slide = process.env["FADE_SLIDE"] ?? "test_001.tif";
const middle = { x: 720, y: 450 };

test.use({ viewport: { width: 1440, height: 900 } });

async function drag(page: Page, dx: number, dy: number): Promise<void> {
  const from = { x: middle.x - dx / 2, y: middle.y - dy / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 60 });
  await page.mouse.up();
}

async function measure(page: Page, action: () => Promise<void>): Promise<FrameSample> {
  await page.evaluate(() => window.fadeBench.start());
  await action();
  return page.evaluate(() => window.fadeBench.stop());
}

const pool = (samples: readonly FrameSample[]) => {
  const sorted = samples.flatMap((sample) => sample.frames).sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.ceil(sorted.length * share) - 1] ?? 0;
  const draws = samples.reduce((sum, sample) => sum + sample.draws, 0);
  const redraw = samples.reduce((sum, sample) => sum + sample.redrawMs, 0);
  return [
    `frames ${sorted.length}`,
    `median ${at(0.5).toFixed(1)}`,
    `p95 ${at(0.95).toFixed(1)}`,
    `worst ${at(1).toFixed(1)}`,
    `over16.7 ${sorted.filter((ms) => ms > 16.75).length}`,
    `missed ${sorted.filter((ms) => ms > 25).length}`,
    `draws ${draws}`,
    `msPerDraw ${(redraw / Math.max(1, draws)).toFixed(2)}`,
    `longTasks ${samples.reduce((sum, sample) => sum + sample.longTasksMs, 0).toFixed(0)}`,
  ].join(" ");
};

test("what the tile fade costs while panning and zooming", async ({ browser }) => {
  const kept = new Map<string, FrameSample[]>();
  const servers = new Map<string, Awaited<ReturnType<typeof serve>>>();
  for (const build of builds) {
    const routes = { "/app": `${outRoot}/${build}`, "/cache": fixturesDir() };
    servers.set(build, await serve(routes, { headers: crossOriginIsolated }));
  }
  for (let round = 0; round < rounds; round++) {
    for (const cells of [false, true]) {
      for (const build of round % 2 === 0 ? builds : [...builds].reverse()) {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const origin = servers.get(build)?.url("") ?? "";
        await page.goto(`${origin}/app/tile-fade-bench.html`);
        await page.waitForFunction(() => window.fadeBench !== undefined);
        const opened = await page.evaluate(([url, drawn]) => window.fadeBench.open(url, drawn), [
          `${origin}/cache/${slide}`,
          cells,
        ] as const);
        if (round === 0 && !cells) console.log(`${build}: ${opened.renderer}`);
        const keep = (name: string, sample: FrameSample) => {
          const key = `${cells ? "cells" : "slide"} ${name} ${build}`;
          kept.set(key, [...(kept.get(key) ?? []), sample]);
          console.log(`round ${round + 1} ${key}: ${pool([sample])}`);
        };
        const settled = await measure(page, () =>
          page.evaluate(async () => {
            await window.fadeBench.place(10);
          }),
        );
        keep("settle", settled);
        for (const magnification of [5, 20]) {
          await page.evaluate((power) => window.fadeBench.place(power), magnification);
          const pan = await measure(page, async () => {
            await drag(page, 1100, 0);
            await drag(page, 0, 700);
            await drag(page, -1100, 0);
            await drag(page, -1100, -700);
          });
          keep(`pan${magnification}x`, pan);
        }
        await page.evaluate(() => window.fadeBench.place(5));
        const zoom = await measure(page, async () => {
          await page.mouse.move(middle.x + 200, middle.y + 100);
          for (const step of [-100, 100, -100]) {
            for (let notch = 0; notch < 12; notch++) {
              await page.mouse.wheel(0, step);
              await page.waitForTimeout(30);
            }
          }
          await page.waitForTimeout(400);
        });
        keep("zoom", zoom);
        await page.close();
      }
    }
  }
  for (const [key, samples] of [...kept].sort()) console.log(`ALL ${key}: ${pool(samples)}`);
  for (const server of servers.values()) await server.close();
  expect(kept.size).toBe(builds.length * 8);
});
