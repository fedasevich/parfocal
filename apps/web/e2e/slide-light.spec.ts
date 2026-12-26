import { expect, type Page, test } from "./a11y.ts";
import { serveChannelSlide } from "./channel-slide.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const reviewSlide = "00000000-0000-4000-8005-000000000001";
const reviewTask = "00000000-0000-4000-8007-000000000014";

async function openSlide(page: Page) {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page.getByTestId("slide-row").filter({ hasText: "tumor_044" }).click();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });
  await page.getByRole("tab", { name: "Display" }).click();
}

async function colourAt(page: Page, x: number, y: number): Promise<number[]> {
  const box = await page.getByTestId("slide-host").boundingBox();
  if (box === null) throw new Error("No stage");
  const clip = { x: box.x + box.width * x, y: box.y + box.height * y, width: 4, height: 4 };
  const shot = (await page.screenshot({ clip })).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    context?.drawImage(image, 0, 0);
    return Array.from(context?.getImageData(1, 1, 1, 1).data ?? []).slice(0, 3);
  }, shot);
}

test("contrast sits beside brightness, is remembered, reset and stepped with the keys", async ({
  page,
}) => {
  await openSlide(page);
  const zone = page.getByTestId("display-slide-look");
  const bar = page.getByTestId("magnification-bar");
  await expect(page.getByTestId("display-channels")).toHaveCount(0);
  await zone.getByRole("button", { name: "More contrast" }).click();
  await zone.getByRole("button", { name: "More contrast" }).click();
  await expect(bar.getByRole("button", { name: /contrast 120%$/ })).toBeAttached();
  await page.getByTestId("slide-host").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Alt+Shift+ArrowDown");
  await expect(bar.getByRole("button", { name: /brightness 100% contrast 110%$/ })).toBeAttached();
  await page.reload();
  await expect(bar.getByRole("button", { name: /contrast 110%$/ })).toBeAttached();
  await page.getByRole("tab", { name: "Display" }).click();
  await zone.getByRole("button", { name: "Reset slide light" }).click();
  await expect(bar.getByRole("button", { name: /contrast 100%$/ })).toBeAttached();
});

test("another window of the app follows the slide light at once", async ({ page, context }) => {
  await openSlide(page);
  const other = await context.newPage();
  await other.goto("/settings/display");
  await other.getByRole("button", { name: "Raise Slide contrast" }).click();
  await expect(
    page.getByTestId("magnification-bar").getByRole("button", { name: /contrast 110%$/ }),
  ).toBeAttached();
});

test("a fluorescence slide lists its stains with name, color and range from the file", async ({
  page,
}) => {
  await serveChannelSlide(page);
  await openSlide(page);
  const zone = page.getByTestId("display-channels");
  const rows = zone.getByTestId("slide-channel");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("DAPI");
  await expect(rows.nth(1)).toContainText("FITC");
  await expect(rows.nth(2)).toContainText("TRITC");
  await expect(zone.getByRole("button", { name: "Color of DAPI: Blue" })).toBeVisible();
  const [, , blue = 0] = await colourAt(page, 0.5, 0.3);
  expect(blue).toBeGreaterThan(60);
  await zone.getByRole("button", { name: "Hide DAPI" }).click();
  await expect.poll(async () => (await colourAt(page, 0.5, 0.3))[2]).toBeLessThan(10);
  await zone.getByRole("button", { name: "Show DAPI" }).click();
  await zone.getByRole("button", { name: "Color of DAPI: Blue" }).click();
  await page.getByRole("radio", { name: "Red" }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await expect(zone.getByRole("button", { name: "Color of DAPI: Red" })).toBeFocused();
  await expect.poll(async () => (await colourAt(page, 0.5, 0.3))[2]).toBeLessThan(10);
  const top = zone.getByRole("slider", { name: "DAPI, shown at full color" });
  const before = await rows.nth(0).textContent();
  await top.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(rows.nth(0)).not.toHaveText(before ?? "");
  await page.reload();
  await page.getByRole("tab", { name: "Display" }).click();
  await expect(zone.getByRole("button", { name: "Color of DAPI: Red" })).toBeVisible();
  await zone.getByRole("button", { name: "Reset stains" }).click();
  await expect(zone.getByRole("button", { name: "Color of DAPI: Blue" })).toBeVisible();
});

test("a 16-bit slide with four stains and no ranges in the file opens visible", async ({
  page,
}) => {
  await serveChannelSlide(page, "synthetic-mxif-uint16-be");
  await openSlide(page);
  const rows = page.getByTestId("display-channels").getByTestId("slide-channel");
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).not.toContainText("0 to 65,535");
});

test("a contrast locked by the task holds, says why and leaves brightness free", async ({
  page,
}) => {
  const look = { contrast: 120, reason: "Everyone reads the same picture" };
  await page.addInitScript((slide_look) => {
    sessionStorage.setItem(
      "parfocal.fake.sent-task-display",
      JSON.stringify({ "RT-14": { slide_look } }),
    );
  }, look);
  await page.goto(`/projects/${p07}/slides/${reviewSlide}?task=${reviewTask}&mode=review`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });
  const bar = page.getByTestId("magnification-bar");
  await expect(bar.getByRole("button", { name: /contrast 120%$/ })).toBeAttached();
  await page.keyboard.press("Alt+Shift+ArrowUp");
  await page.keyboard.press("Alt+ArrowUp");
  await expect(bar.getByRole("button", { name: /brightness 110% contrast 120%$/ })).toBeAttached();
  await page.getByRole("tab", { name: "Display" }).click();
  const zone = page.getByTestId("display-slide-look");
  await expect(zone).toContainText("Locked by the task: Everyone reads the same picture");
  await expect(zone.getByRole("slider", { name: "Slide contrast" })).toHaveCount(0);
  await expect(zone.getByRole("slider", { name: "Slide brightness" })).toHaveCount(1);
});

test("on a phone every slider keeps its room and no stain name is cut away", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serveChannelSlide(page);
  await page.goto(`/projects/${p07}/slides/00000000-0000-4000-8005-000000000005`);
  await page.getByRole("tab", { name: "Display" }).click();
  const zones = [page.getByTestId("display-slide-look"), page.getByTestId("display-channels")];
  await expect(zones[1] as (typeof zones)[0]).toBeVisible({ timeout: 15_000 });
  for (const zone of zones) {
    const outer = await zone.boundingBox();
    const sliders = zone.locator('[data-slot="slider"]');
    for (const slider of await sliders.all()) {
      const box = await slider.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThan(60);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan((outer?.x ?? 0) + (outer?.width ?? 0));
    }
  }
  const name = await page.getByText("DAPI", { exact: true }).boundingBox();
  expect(name?.width ?? 0).toBeGreaterThan(25);
});
