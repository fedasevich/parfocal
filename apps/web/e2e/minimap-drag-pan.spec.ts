import { expect, type Locator, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const rt14 = "00000000-0000-4000-8007-000000000014";
const fullViewer = `/projects/${p07}/slides/${tumor044}?task=${rt14}&as=DH`;

test.use({ viewport: { width: 1440, height: 900 } });

async function zoomedIn(page: Page) {
  await page.goto(fullViewer);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  const area = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 800, height: 600 };
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  for (let step = 0; step < 6; step += 1) {
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(60);
  }
  const minimap = page.getByTestId("stage-minimap");
  await expect(minimap).toBeVisible();
  return minimap;
}

async function settledBox(locator: Locator) {
  await expect(async () => {
    const before = await locator.boundingBox();
    await locator.page().waitForTimeout(1_000);
    expect(await locator.boundingBox()).toEqual(before);
  }).toPass();
  const box = await locator.boundingBox();
  if (box === null) throw new Error("no box");
  return box;
}

const centreOf = async (page: Page) => {
  const camera = (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "";
  const [x = 0, y = 0] = camera.split(",").map(Number);
  return { x, y };
};

test("dragging the minimap's view box pans the main view live with grab cursors and no dimming", async ({
  page,
}) => {
  const minimap = await zoomedIn(page);
  const view = minimap.locator('[data-slot="map-viewport"]').first();
  const open = minimap.getByRole("button", { name: "Open the whole slide" });
  await settledBox(minimap);
  const box = await settledBox(view);
  const before = await centreOf(page);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  await page.mouse.move(x - 2, y);
  await page.mouse.move(x, y);
  await expect(open).toHaveCSS("cursor", "grab");
  await expect(minimap).not.toHaveAttribute("data-faded", "true");
  await expect(minimap).toHaveCSS("opacity", "1");

  const held = await minimap.boundingBox();
  await page.mouse.down();
  await page.mouse.move(x + 12, y + 8, { steps: 4 });
  await expect(open).toHaveCSS("cursor", "grabbing");
  await expect.poll(async () => (await centreOf(page)).x).toBeGreaterThan(before.x);
  const midway = await centreOf(page);
  await page.waitForTimeout(1_200);
  expect(await minimap.boundingBox()).toEqual(held);
  expect(await centreOf(page)).toEqual(midway);
  await page.mouse.move(x + 24, y + 16, { steps: 4 });
  await expect.poll(async () => (await centreOf(page)).x).toBeGreaterThan(midway.x);
  expect((await centreOf(page)).x - before.x).toBeCloseTo((midway.x - before.x) * 2, 0);
  await expect(minimap).toHaveCSS("opacity", "1");
  await page.mouse.up();

  const after = await centreOf(page);
  expect(after.y).toBeGreaterThan(before.y);
  await expect(page.getByRole("dialog", { name: "Whole slide" })).toHaveCount(0);
  await expect(open).toHaveCSS("cursor", "grab");
});

test("dragging the view box far past the edge keeps the camera on the slide", async ({ page }) => {
  const minimap = await zoomedIn(page);
  const view = minimap.locator('[data-slot="map-viewport"]').first();
  await settledBox(minimap);
  const box = await settledBox(view);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 2000, y - 2000, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await centreOf(page)).x).toBe(0);
  expect((await centreOf(page)).y).toBe(0);
});

test("a plain click on the minimap still opens the whole slide", async ({ page }) => {
  const minimap = await zoomedIn(page);
  const view = minimap.locator('[data-slot="map-viewport"]').first();
  await settledBox(minimap);
  const box = await settledBox(view);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("dialog", { name: "Whole slide" })).toBeVisible();
});
