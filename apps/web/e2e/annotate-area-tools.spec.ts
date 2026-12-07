import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const byHand = "00000000-0000-4000-8005-000000000014";
const areaDone =
  '[data-testid="slide-stage"][data-save-state="saved"][data-unsaved="0"]:has([data-testid="polygon-shape"])';

test.use({ viewport: { width: 1440, height: 900 } });

type Origin = { x: number; y: number };

async function openSlide(page: Page) {
  await page.goto(`/projects/${p07}/slides/${byHand}?task=${annotateTask}&tab=objects&as=DH`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await expect(stage).toHaveAttribute("data-layer", "shared");
  return stage;
}

const corners = [
  [520, 250],
  [760, 260],
  [740, 470],
  [530, 450],
] as const;

async function dragBox(page: Page, box: Origin) {
  await page.mouse.move(box.x + 520, box.y + 250);
  await page.mouse.down();
  await page.mouse.move(box.x + 740, box.y + 450, { steps: 4 });
  await page.mouse.up();
}

const drawers: Record<string, (page: Page, box: Origin) => Promise<void>> = {
  polygon: async (page, box) => {
    await page.keyboard.press("p");
    for (const [x, y] of corners) await page.mouse.click(box.x + x, box.y + y);
    await page.mouse.click(box.x + corners[0][0] + 14, box.y + corners[0][1] + 12);
  },
  rectangle: async (page, box) => {
    await page.keyboard.press("r");
    await dragBox(page, box);
  },
  ellipse: async (page, box) => {
    await page.keyboard.press("o");
    await dragBox(page, box);
  },
  freehand: async (page, box) => {
    await page.keyboard.press("Shift+P");
    await page.mouse.move(box.x + 520, box.y + 250);
    await page.mouse.down();
    for (const [x, y] of corners.slice(1)) {
      await page.mouse.move(box.x + x, box.y + y, { steps: 6 });
    }
    await page.mouse.move(box.x + 560, box.y + 280, { steps: 4 });
    await page.mouse.up();
  },
};

for (const [tool, draw] of Object.entries(drawers)) {
  test(`an outline made with the ${tool} tool finishes the outline a tumor area task`, async ({
    page,
  }) => {
    const stage = await openSlide(page);
    const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
    await draw(page, box);
    await expect(page.getByTestId("polygon-shape")).toHaveCount(1);
    await expect(page.locator(areaDone)).toHaveCount(1);
  });
}
