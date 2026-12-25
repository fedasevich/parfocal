import { expect, test } from "@playwright/test";
import { WEBGPU_SWIFTSHADER_ARGS } from "../../golden-images/src/playwright.ts";
import { harnessUrl } from "./cdp.ts";

test.use({ launchOptions: { args: [...WEBGPU_SWIFTSHADER_ARGS] } });

for (const route of ["deck-webgpu", "custom-webgpu"] as const) {
  test(`the ${route} route never shows the empty page while sharper tiles arrive`, async ({
    page,
  }) => {
    await page.goto(harnessUrl("/app/route-switch.html"));
    await page.waitForFunction(() => window.routeSwitchHarness !== undefined);
    await page.evaluate((slide) => window.routeSwitchHarness.open(slide), {
      url: harnessUrl("/cache/CMU-1-Small-Region.svs"),
      formatId: "aperio-svs" as const,
      camera: { x: 1100, y: 1500, zoom: -1 },
    });
    await page.evaluate((next) => window.routeSwitchHarness.switchTo(next), route);
    const alphas = await page.evaluate(async (drawsHere) => {
      const canvas = document.querySelector("#viewer canvas") as HTMLCanvasElement;
      const probe = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
      if (probe === null) throw new Error("no probe");
      const seen: number[] = [];
      const look = () => {
        probe.clearRect(0, 0, 1, 1);
        probe.drawImage(canvas, canvas.width / 2, canvas.height / 2, 1, 1, 0, 0, 1, 1);
        seen.push(probe.getImageData(0, 0, 1, 1).data[3] ?? 0);
      };
      if (drawsHere) {
        type Methods = Record<string, (this: unknown, ...args: unknown[]) => unknown>;
        const queue = GPUQueue.prototype as unknown as Methods;
        const context = GPUCanvasContext.prototype as unknown as Methods;
        const { submit } = queue;
        const { getCurrentTexture } = context;
        let drawing = false;
        context["getCurrentTexture"] = function () {
          drawing = true;
          return getCurrentTexture?.call(this);
        };
        queue["submit"] = function (...args) {
          submit?.apply(this, args);
          if (drawing) look();
          drawing = false;
        };
      }
      const until = performance.now() + 1500;
      window.routeSwitchHarness.look({ x: 1100, y: 1500, zoom: 0 });
      while (performance.now() < until) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (!drawsHere) look();
      }
      return seen;
    }, route === "deck-webgpu");
    const thin = alphas.filter((alpha) => alpha < 250).length;
    console.log(`${route}: ${thin} of ${alphas.length} frames show the page through the slide`);
    expect(alphas.at(-1)).toBe(255);
    expect(thin).toBe(0);
  });
}
