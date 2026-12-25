import { expect, type Page, test } from "./a11y.ts";
import { chromeBudget, chromeHeight, chromeShare, chromeWidths } from "./chrome-share.ts";
import { openLiveObjects } from "./live-viewer.ts";

test.describe.configure({ timeout: 90_000 });

const bar = (page: Page) => page.getByTestId("live-top-bar");
const panel = (page: Page) => page.getByTestId("stage-inspector");
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings" });

test("every control in the top bar works from the keyboard and its windows close on Escape or a click outside", async ({
  page,
}) => {
  await openLiveObjects(page);
  await expect(bar(page).getByRole("link", { name: "My work" })).toBeVisible();
  const windows = [
    [bar(page).getByTestId("slide-picker"), "Slides in this folder and task"],
    [bar(page).getByRole("button", { name: /% done/ }), "Review progress"],
  ] as const;
  for (const [button, name] of windows) {
    const window = page.getByRole("dialog", { name });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(window).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(window).toBeHidden();
    await button.click();
    await expect(window).toBeVisible();
    await page.getByRole("heading", { name: "Objects on A1" }).click();
    await expect(window).toBeHidden();
  }
  await bar(page).getByRole("button", { name: "Account menu" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: /Settings/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: /Settings/ })).toBeHidden();
});

test("the frame of a review takes at most its share of the window", async ({ page }) => {
  for (const width of chromeWidths) {
    await page.setViewportSize({ width, height: chromeHeight });
    await openLiveObjects(page);
    await expect(page.locator('[data-slot="tool-rail"]')).toBeVisible();
    await expect(panel(page)).toBeVisible();
    await expect.poll(() => chromeShare(page), { message: `at ${width}` }).toBeGreaterThan(0);
    if (width === 1440) await expect.poll(() => chromeShare(page)).toBeLessThan(chromeBudget);
  }
});

test("the side panel takes the width chosen in Settings and hides behind its tab", async ({
  page,
}) => {
  await page.goto("/settings/layout");
  const wide = settings(page)
    .getByRole("radiogroup", { name: "Side panel width" })
    .getByRole("radio", { name: "Wide" });
  await wide.click();
  await expect(wide).toBeChecked();
  await page.reload();
  await openLiveObjects(page);
  await expect.poll(async () => (await panel(page).boundingBox())?.width).toBe(420);
  await page.goto("/settings/layout");
  const hide = settings(page).getByRole("switch", { name: "Hide the panel" });
  await hide.click();
  await expect(hide).toBeChecked();
  await page.reload();
  await openLiveObjects(page, "", "attached");
  await expect(page.getByTestId("inspector-tab")).toHaveAccessibleName(
    /^Show the side panel, Objects( \d+)?$/,
  );
  await expect(panel(page)).toBeHidden();
});

test.describe("on a tablet", () => {
  test.use({ viewport: { width: 1024, height: 1366 }, hasTouch: true });

  test("tools and answers are large enough to touch and the panel is a sheet in three heights", async ({
    page,
  }) => {
    await openLiveObjects(page, "&object=T5");
    await expect.poll(async () => (await bar(page).boundingBox())?.height).toBe(56);
    const rail = page.locator('[data-slot="tool-rail"]');
    const left = (await rail.boundingBox())?.x ?? 0;
    const tools = rail.locator('[data-slot="tool-rail-button"]');
    await expect(tools.first()).toBeVisible();
    for (const tool of await tools.all()) {
      const box = await tool.boundingBox();
      expect(box?.width).toBe(56);
      expect(box?.height).toBe(56);
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(left);
    }
    const sheet = page.locator('[data-slot="bottom-sheet"]');
    const heights = [
      ["peek", 88],
      ["half", Math.round(1366 * 0.4)],
      ["full", Math.round(1366 * 0.85)],
    ] as const;
    for (const [name, height] of heights) {
      if (name !== "peek") await page.getByRole("button", { name: "Resize the panel" }).tap();
      await expect(sheet).toHaveAttribute("data-height", name);
      await expect
        .poll(async () => Math.round((await sheet.boundingBox())?.height ?? 0))
        .toBe(height);
    }
    const answers = page.locator('[data-slot="decision-buttons"]').getByRole("button");
    await expect(answers.first()).toBeVisible();
    for (const answer of await answers.all()) {
      const height = Math.round((await answer.boundingBox())?.height ?? 0);
      expect(height).toBeGreaterThanOrEqual(52);
      expect(height).toBeLessThanOrEqual(60);
    }
  });
});
