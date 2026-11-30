import { expect, type Page } from "./a11y.ts";

const STILL_FOR_MS = 400;

export async function cameraAtRest(page: Page): Promise<void> {
  const host = page.getByTestId("slide-host").first();
  await expect(async () => {
    const before = await host.getAttribute("data-camera");
    await page.waitForTimeout(STILL_FOR_MS);
    expect(await host.getAttribute("data-camera")).toBe(before);
  }).toPass({ timeout: 15_000, intervals: [50] });
}
