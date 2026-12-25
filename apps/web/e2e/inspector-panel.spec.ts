import { expect, type Page, test } from "./a11y.ts";

const panel = (page: Page) => page.getByRole("complementary", { name: "Side panel" });
const handle = (page: Page) => page.getByRole("separator", { name: "Resize the side panel" });
const tab = (page: Page) => page.getByTestId("inspector-tab");

async function openViewer(page: Page) {
  await page.goto(
    "/projects/00000000-0000-4000-8003-000000000007/slides/00000000-0000-4000-8005-000000000001?task=00000000-0000-4000-8007-000000000014&mode=review",
  );
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
  await expect(panel(page)).toBeVisible();
}

function settingsSaved(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" && response.url().endsWith("/api/me/setting-layers"),
  );
}

async function widthOf(page: Page) {
  const box = await panel(page).boundingBox();
  return Math.round(box?.width ?? 0);
}

async function dragTo(page: Page, targetX: number) {
  const box = await handle(page).boundingBox();
  if (!box) throw new Error("no resize handle");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(targetX, y, { steps: 6 });
  await page.mouse.up();
}

test.describe.configure({ timeout: 90_000 });

test("the panel opens at 340 and a drag resizes it between 280 and 560", async ({ page }) => {
  await openViewer(page);
  await expect.poll(() => widthOf(page)).toBe(340);
  const viewport = page.viewportSize()?.width ?? 1280;
  await dragTo(page, viewport - 450);
  await expect.poll(() => widthOf(page)).toBe(450);
  await dragTo(page, viewport - 900);
  await expect.poll(() => widthOf(page)).toBe(560);
  await dragTo(page, viewport - 250);
  await expect.poll(() => widthOf(page)).toBe(280);
  await dragTo(page, viewport - 240);
  await expect.poll(() => widthOf(page)).toBe(280);
});

test("dragging below 220 hides the panel, a floating tab names the section and brings it back", async ({
  page,
}) => {
  await openViewer(page);
  const viewport = page.viewportSize()?.width ?? 1280;
  await dragTo(page, viewport - 150);
  await expect(panel(page)).toHaveCount(0);
  await expect(tab(page)).toContainText("Objects");
  await expect(tab(page)).toContainText(/\d/);
  await tab(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(tab(page)).toHaveCount(0);
});

test("I hides and restores the panel and the rail has no panel button", async ({ page }) => {
  await openViewer(page);
  await page.keyboard.press("i");
  await expect(panel(page)).toHaveCount(0);
  await expect(tab(page)).toBeVisible();
  await page.keyboard.press("i");
  await expect(panel(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Hide the side panel/ })).toHaveCount(0);
  await expect(page.getByLabel("Hide while panning")).toHaveCount(0);
});

test("the width and the hidden state survive a reload", async ({ page }) => {
  test.setTimeout(60_000);
  await openViewer(page);
  const viewport = page.viewportSize()?.width ?? 1280;
  const widthSaved = settingsSaved(page);
  await dragTo(page, viewport - 420);
  await widthSaved;
  await page.reload();
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => widthOf(page)).toBe(420);
  const hiddenSaved = settingsSaved(page);
  await page.keyboard.press("i");
  await hiddenSaved;
  await page.reload();
  await expect(tab(page)).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test("the arrow keys resize the focused handle", async ({ page }) => {
  await openViewer(page);
  await handle(page).focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => widthOf(page)).toBe(360);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => widthOf(page)).toBe(320);
});
