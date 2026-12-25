import { expect, type Page, test } from "./a11y.ts";
import { openLiveObjects } from "./live-viewer.ts";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const peek = (page: Page) => page.getByRole("dialog", { name: "Whole slide" });
const minimap = (page: Page) => page.locator('[data-slot="smart-minimap"]');
const cameraY = async (page: Page) =>
  ((await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "").split(",")[1];

test("the whole slide shows while Z is held, stays after a tap, and opens from the ring and the minimap", async ({
  page,
}) => {
  await openLiveObjects(page, "&x=0.5&y=0.5&z=3");
  await expect(minimap(page)).toBeVisible();
  await page.keyboard.down("z");
  await expect(peek(page)).toBeVisible();
  await page.waitForTimeout(500);
  await page.keyboard.up("z");
  await expect(peek(page)).toHaveCount(0);
  await page.keyboard.press("z");
  await expect(peek(page)).toBeVisible();
  await page.keyboard.press("z");
  await expect(peek(page)).toHaveCount(0);

  await page.getByRole("button", { name: /% done/ }).click();
  await page
    .getByRole("dialog", { name: "Review progress" })
    .getByRole("button", { name: "Whole slide", exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "Review progress" })).toHaveCount(0);
  await expect(peek(page)).toBeVisible();
  await page.getByRole("button", { name: "Back to the view" }).click();
  await expect(peek(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Open the whole slide" }).click();
  await expect(peek(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(peek(page)).toHaveCount(0);
});

test("a click on the whole slide goes there and Alt with the left arrow goes back", async ({
  page,
}) => {
  await openLiveObjects(page, "&x=0.5&y=0.5&z=3");
  await expect(minimap(page)).toBeVisible();
  const before = await cameraY(page);
  await page.keyboard.press("z");
  const slide = page.getByRole("img", { name: "The whole slide. Click a place to go there" });
  const box = await slide.boundingBox();
  if (box === null) throw new Error("the whole slide has no box");
  await slide.click({ position: { x: box.width / 2, y: box.height / 4 } });
  await expect(peek(page)).toHaveCount(0);
  await expect.poll(async () => Math.abs(Number(await cameraY(page)) - 192)).toBeLessThan(8);
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(() => cameraY(page)).toBe(before);
});

test("the minimap turns into the small area map at high power", async ({ page }) => {
  await openLiveObjects(page, "&x=0.5&y=0.5&z=20");
  await expect(minimap(page)).toHaveAttribute("data-mode", "area");
  await expect(minimap(page)).toHaveAttribute("data-size", "compact");
});

test("the filter chips narrow the object list and Show the cells opens the cells", async ({
  page,
}) => {
  await openLiveObjects(page);
  const panel = page.getByTestId("stage-inspector");
  const rows = page.getByTestId("object-row");
  await expect(rows.and(page.locator('[data-object="T1"]'))).toHaveCount(1);
  await panel.getByRole("button", { name: /^Open \d/ }).click();
  await expect(rows.and(page.locator('[data-object="T1"]'))).toHaveCount(0);
  await expect(rows.and(page.locator('[data-object="T5"]'))).toHaveCount(1);
  await panel.getByRole("button", { name: "Show the cells" }).click();
  await expect(page.getByRole("region", { name: "Cells in your sample" })).toBeVisible();
});
