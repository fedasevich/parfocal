import { expect, test } from "@playwright/test";
import { samVariant } from "../src/index.ts";
import { benchOriginVariable, missingGraphs } from "./global-setup.ts";

test("a lost GPU device stops the client, and a new one encodes again", async ({
  page,
  browser,
}) => {
  const variant = samVariant("webgpu");
  const missing = missingGraphs([variant.encoder, variant.decoder]);
  test.skip(missing.length > 0, `models not exported: ${missing.join(", ")}`);
  const origin = process.env[benchOriginVariable];
  if (!origin) throw new Error("Run this test through playwright.sam.config.ts");

  await page.goto(`${origin}/app/device-loss.html`);
  await page.waitForFunction(() => window.deviceLoss !== undefined);
  const start = () => page.evaluate((url) => window.deviceLoss.start(url), `${origin}/models`);
  const encode = (id: string) => page.evaluate((view) => window.deviceLoss.encode(view), id);
  const provider = await start();
  test.skip(provider !== "webgpu", "this machine gives no WebGPU adapter");
  expect(await encode("before")).toBe("encoded");

  const session = await browser.newBrowserCDPSession();
  await session.send("Browser.crashGpuProcess").catch(() => undefined);

  await expect
    .poll(() => page.evaluate(() => window.deviceLoss.failure()), { timeout: 15_000 })
    .toBe("SamStoppedError");
  expect(await encode("after")).toBe("SamStoppedError");

  await page.evaluate(() => window.deviceLoss.close());
  expect(await start()).toBe("webgpu");
  expect(await encode("again")).toBe("encoded");
});
