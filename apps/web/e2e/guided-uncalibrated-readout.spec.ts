import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

const resolutionUnitByte = 162;
const resolutionUnitNone = 1;

test.use({ viewport: { width: 1440, height: 900 } });

async function withoutPixelSize(page: Page) {
  await page.context().route("**/levels.json", async (route) => {
    const response = await route.fetch();
    const table = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...table, scale: {} } });
  });
  await page.context().route("**/slide.tiff", async (route) => {
    const response = await route.fetch();
    const body = await response.body();
    const from = Number(/bytes (\d+)-/.exec(response.headers()["content-range"] ?? "")?.[1] ?? 0);
    const at = resolutionUnitByte - from;
    if (at >= 0 && at < body.length) body[at] = resolutionUnitNone;
    await route.fulfill({ response, body });
  });
}

test("guided review on a slide with no pixel size shows a readout that follows plus and minus", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await withoutPixelSize(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  const controls = page.getByTestId("stage-guided-view");
  const readout = page.getByTestId("stage-guided-readout");
  const percent = /^\d+(\.\d+)?%$/;
  await expect(readout).toHaveText(percent);
  await expect(readout).toHaveAttribute("data-calibrated", "false");
  await expect(readout).toHaveAttribute("aria-description", /no pixel size/);
  const before = (await readout.textContent()) ?? "";
  await controls.getByRole("button", { name: "Zoom in" }).click();
  await expect(readout).not.toHaveText(before);
  await expect(readout).toHaveText(percent);
  const zoomedIn = (await readout.textContent()) ?? "";
  await controls.getByRole("button", { name: "Zoom out" }).click();
  await expect(readout).not.toHaveText(zoomedIn);
  await expect(readout).toHaveText(percent);
});

test("guided review on a slide with a pixel size still reads its magnification", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
  const readout = page.getByTestId("stage-guided-readout");
  await expect(readout).toHaveText(/×$/);
  await expect(readout).toHaveAttribute("data-calibrated", "true");
});
