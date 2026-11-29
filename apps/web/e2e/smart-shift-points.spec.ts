import { expect, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";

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
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 800, height: 600 };
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(centre.x, centre.y);
  for (let turn = 0; turn < 25; turn++) {
    await page.mouse.wheel(0, -300);
  }
  await page.keyboard.press("s");
  await expect(stage).toHaveAttribute("data-tool", "smart");
  return { centre };
}

const layer = (page: Page) => page.getByTestId("smart-layer");

async function shiftClick(page: Page, x: number, y: number) {
  await page.keyboard.down("Shift");
  await page.mouse.click(x, y);
  await page.keyboard.up("Shift");
}

test("Shift clicks a few pixels from the first click add points at a deep zoom", async ({
  page,
}) => {
  const { centre } = await openSmart(page);
  await page.mouse.click(centre.x, centre.y);
  await expect(layer(page)).toHaveAttribute("data-phase", "ready");
  await shiftClick(page, centre.x + 3, centre.y);
  await expect(layer(page)).toHaveAttribute("data-phase", "ready");
  await shiftClick(page, centre.x, centre.y + 3);
  await expect(layer(page)).toHaveAttribute("data-phase", "ready");
  await expect(layer(page)).toHaveAttribute("data-points", "3");
  await expect(page.getByTestId("proposal-layer")).toHaveAttribute("data-proposals", "1");
});
