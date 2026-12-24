import { fileURLToPath } from "node:url";
import { fixturesDir } from "@parfocal/test-fixtures";
import { expect, test } from "@playwright/test";
import { crossOriginIsolated } from "../browser/global-setup.ts";
import { serve } from "../test/pixel-source/serve.ts";
import type { OpacitySample } from "./page/object-opacity-harness.ts";

const outRoot = fileURLToPath(new URL("../node_modules/.cache/tile-fade", import.meta.url));
const builds = (process.env["FADE_BUILDS"] ?? "before,after").split(",");
const slide = process.env["FADE_SLIDE"] ?? "CMU-1.svs";

const at = (values: readonly number[], share: number) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * share) - 1]?.toFixed(1);

test("what a drag of the opacity slider costs with 41,952 cells", async ({ browser }) => {
  for (let round = 0; round < 3; round++) {
    for (const build of round % 2 === 0 ? builds : [...builds].reverse()) {
      const server = await serve(
        { "/app": `${outRoot}/${build}`, "/cache": fixturesDir() },
        { headers: crossOriginIsolated },
      );
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${server.url("")}/app/object-opacity.html`);
      await page.waitForFunction(() => window.measureOpacity !== undefined);
      const sample: OpacitySample = await page.evaluate(
        (url) => window.measureOpacity(url),
        `${server.url("")}/cache/${slide}`,
      );
      console.log(
        `round ${round + 1} ${build}: step median ${at(sample.stepMs, 0.5)} worst ${at(sample.stepMs, 1)}, frame median ${at(sample.frames, 0.5)} p95 ${at(sample.frames, 0.95)} worst ${at(sample.frames, 1)}, long tasks ${sample.longTasksMs.toFixed(0)}`,
      );
      expect(sample.frames.length).toBe(60);
      await page.close();
      await server.close();
    }
  }
});
