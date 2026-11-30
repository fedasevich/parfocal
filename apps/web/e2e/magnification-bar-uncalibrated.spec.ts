import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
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

async function openSlide(page: Page) {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page.getByTestId("slide-row").filter({ hasText: "tumor_044" }).click();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });
  const bar = page.getByTestId("magnification-bar");
  await expect(bar).toBeVisible();
  return bar;
}

test("a slide with no pixel size shows the bar with relative zoom steps and brightness and no objectives", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await withoutPixelSize(page);
  const bar = await openSlide(page);
  await expect(bar).toHaveAttribute("data-relative", "true");
  await expect(bar).toHaveAttribute("data-tip", /no pixel size/);
  await expect(bar).toHaveAttribute("aria-label", /^Zoom \d/);
  await expect(bar.locator('[data-part="current"]')).toHaveText(/^\d+(\.\d+)?%$/);
  await expect(bar.locator('[data-part="scale"]')).toHaveCount(0);
  await bar.hover();
  await expect(bar).toHaveAttribute("data-open", "true");
  await expect(bar.locator('[data-part="readout"]')).toHaveCount(0);
  await expect(bar).not.toContainText("µm/px");
  await expect(bar.getByRole("button", { name: /×$/ })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "25%", exact: true })).toBeVisible();
  await bar.getByRole("button", { name: "200%", exact: true }).click();
  await expect(bar.locator('[data-part="current"]')).toHaveText("200%");
  await expect(bar.getByRole("button", { name: "200%", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await bar.getByRole("button", { name: "400%", exact: true }).click();
  await expect(bar.locator('[data-part="current"]')).toHaveText("400%");
  await page.keyboard.press("Alt+5");
  await expect(bar.locator('[data-part="current"]')).toHaveText("200%");
  await bar.getByRole("button", { name: /^Slide brightness 100%/ }).click();
  await expect(page.getByRole("dialog", { name: "Slide brightness" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+ArrowDown");
  await expect(bar.getByRole("button", { name: /^Slide brightness 90%/ })).toBeVisible();
});

test("a slide with a pixel size keeps the objective bar", async ({ page }) => {
  const bar = await openSlide(page);
  await expect(bar).not.toHaveAttribute("data-relative", /.*/);
  await expect(bar).toHaveAttribute("aria-label", /^Magnification \d/);
  await expect(bar.locator('[data-part="scale"]')).toHaveCount(1);
  await expect(bar.locator('[data-part="readout"]')).toHaveCount(1);
});
