import { expect, type Locator, type Page, test } from "./a11y.ts";
import { liveUrl } from "./live-viewer.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const outlineOf = (target: Locator) =>
  target.evaluate((node) => {
    const style = getComputedStyle(node);
    return style.outlineStyle === "none" ? "none" : `${style.outlineWidth} ${style.outlineOffset}`;
  });

const tabTo = async (page: Page, target: Locator) => {
  await expect
    .poll(
      async () => {
        await page.keyboard.press("Tab");
        return target.evaluate((node) => node === document.activeElement);
      },
      { intervals: [0], timeout: 20_000 },
    )
    .toBe(true);
};

const dragAcross = async (page: Page, target: Locator) => {
  const box = await target.boundingBox();
  if (box === null) throw new Error("not on the page");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 30, y + 30, { steps: 4 });
  await page.mouse.up();
};

test("the slide canvas and the panel handle ring for the keyboard only", async ({ page }) => {
  await page.goto(liveUrl("review"));
  const canvas = page.getByTestId("slide-host").locator("canvas");
  const handle = page.getByRole("separator", { name: "Resize the side panel" });
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready");
  for (const target of [canvas, handle]) {
    await dragAcross(page, target);
    expect(await outlineOf(target)).toBe("none");
  }
  await page.mouse.click(5, 5);
  for (const target of [canvas, handle]) {
    await tabTo(page, target);
    expect(await outlineOf(target)).toBe("2px -2px");
  }
});
