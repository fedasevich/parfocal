import { expect, test } from "@playwright/test";
import { WEBGPU_SWIFTSHADER_ARGS } from "../../golden-images/src/playwright.ts";
import { harnessUrl } from "./cdp.ts";

test.use({ launchOptions: { args: [...WEBGPU_SWIFTSHADER_ARGS] } });

test("the custom WebGPU route keeps its picture while the view grows", async ({ page }) => {
  await page.goto(harnessUrl("/app/route-switch.html"));
  await page.waitForFunction(() => window.routeSwitchHarness !== undefined);
  await page.addStyleTag({ content: "#viewer { width: 500px !important; height: 400px }" });
  await page.evaluate((slide) => window.routeSwitchHarness.open(slide), {
    url: harnessUrl("/cache/CMU-1-Small-Region.svs"),
    formatId: "aperio-svs" as const,
    camera: { x: 1100, y: 1500, zoom: -1 },
  });
  const before = await page.evaluate(() => window.routeSwitchHarness.switchTo("custom-webgpu"));
  expect(before.errors).toEqual([]);

  const seen = await page.evaluate(async () => {
    const viewer = document.getElementById("viewer") as HTMLElement;
    const canvas = viewer.querySelector("canvas") as HTMLCanvasElement;
    const probe = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
    if (probe === null) throw new Error("no probe");
    const alphaAtCentre = () => {
      probe.clearRect(0, 0, 1, 1);
      probe.drawImage(canvas, canvas.width / 2, canvas.height / 2, 1, 1, 0, 0, 1, 1);
      return probe.getImageData(0, 0, 1, 1).data[3] ?? 0;
    };
    const alphas = [alphaAtCentre()];
    for (let step = 1; step <= 40; step++) {
      viewer.style.setProperty("width", `${500 + step * 17}px`, "important");
      await new Promise((resolve) => requestAnimationFrame(resolve));
      alphas.push(alphaAtCentre());
    }
    return alphas;
  });
  const blank = seen.filter((alpha) => alpha < 255).length;
  console.log(`frames without the slide while the view grew: ${blank} of ${seen.length}`);
  const after = await page.evaluate(() => window.routeSwitchHarness.switchTo("custom-webgpu"));
  expect(after.uncapturedGpuErrors).toBe(0);
  expect(after.errors).toEqual([]);
  expect(seen[0]).toBe(255);
  expect(blank).toBe(0);
});
