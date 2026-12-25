import { expect, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";
import { barRows, outlineModel, pickOutlineModel } from "./outline-model.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

async function openSmart(page: Page) {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page
    .getByTestId("slide-row")
    .filter({ hasText: "tumor_044" })
    .getByRole("button", { name: "Open" })
    .click();
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  await switchToAnnotate(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await page.keyboard.press("s");
  await expect(stage).toHaveAttribute("data-tool", "smart");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 800, height: 600 };
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  return { stage, centre };
}

const layer = (page: Page) => page.getByTestId("smart-layer");
const proposals = (page: Page) => page.getByTestId("proposal-layer");

async function settled(page: Page) {
  await expect(layer(page)).toHaveAttribute("data-phase", "ready");
}

for (const width of [1024, 1280]) {
  test(`Accept can be pressed beside the side panel at ${width} pixels with Best`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    const { centre } = await openSmart(page);
    await page.mouse.click(centre.x, centre.y);
    await settled(page);
    await expect(proposals(page)).toHaveAttribute("data-proposals", "1");
    await pickOutlineModel(page, "Best");
    await expect(layer(page)).toHaveAttribute("data-points", "0");
    await expect(proposals(page)).toHaveAttribute("data-proposals", "1");
    if (width >= 1280) expect(await barRows(page)).toBe(1);
    await page.getByTestId("proposal-accept").click();
    await expect(page.getByTestId("polygon-shape")).toHaveCount(1);
  });
}
