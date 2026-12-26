import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const lookSlide = `/projects/${p07}/slides/00000000-0000-4000-8005-000000000005`;

type Seen = { name: string; left: number; top: number; right: number; bottom: number };

async function seenIn(page: Page, root: string, wanted: string): Promise<Seen[]> {
  return page.evaluate(
    ([rootSelector, wantedSelector]) => {
      const frame = document.querySelector(rootSelector ?? "");
      return Array.from(frame?.querySelectorAll(wantedSelector ?? "") ?? []).flatMap((node) => {
        const box = node.getBoundingClientRect();
        const shown = node.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        if (!shown || box.width < 2 || box.height < 2 || node.closest("[inert]")) return [];
        const name = (node.getAttribute("aria-label") ?? node.textContent ?? "").trim();
        const { left, top, right, bottom } = box;
        return [{ name: name || (node.getAttribute("data-slot") ?? ""), left, top, right, bottom }];
      });
    },
    [root, wanted],
  );
}

function overlaps(items: readonly Seen[]): string[] {
  return items.flatMap((a, index) =>
    items
      .slice(index + 1)
      .filter(
        (b) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
      )
      .map((b) => `${a.name} covers ${b.name}`),
  );
}

async function ready(page: Page, address: string) {
  await page.goto(address);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  await expect(page.getByTestId("slide-progress").locator("svg").first()).toBeVisible();
}

const bar = '[data-testid="live-top-bar"]';
const controls =
  '[data-testid="viewer-back"], [data-testid="slide-picker"], [data-testid="slide-progress"], [role="radiogroup"], button:not([data-testid="slide-picker"]):not([data-testid="slide-progress"] *):not([role="radiogroup"] *)';

for (const width of [360, 390]) {
  test(`on a phone ${width} px wide the header keeps every control apart and on the screen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await ready(page, lookSlide);
    const seen = await seenIn(page, bar, controls);
    expect(seen.length).toBeGreaterThan(4);
    expect(overlaps(seen)).toEqual([]);
    for (const item of seen) {
      expect(item.left, item.name).toBeGreaterThanOrEqual(0);
      expect(item.right, item.name).toBeLessThanOrEqual(width);
    }
    const thumb = await page
      .getByTestId("slide-picker")
      .locator('[data-slot="slide-thumb"]')
      .boundingBox();
    const ring = await page.getByTestId("slide-progress").boundingBox();
    expect((thumb?.x ?? 0) + (thumb?.width ?? 0)).toBeLessThanOrEqual(ring?.x ?? 0);
  });
}

for (const width of [1440, 390]) {
  test(`at ${width} px the zoom steps and the slide light do not cover each other`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("parfocal.slide-brightness", "90");
      localStorage.setItem("parfocal.slide-contrast", "120");
    });
    await page.setViewportSize({ width, height: 844 });
    await ready(page, lookSlide);
    const magnification = page.getByTestId("magnification-bar");
    await magnification.focus();
    await expect(magnification).toHaveAttribute("data-open", "true");
    await page.waitForTimeout(600);
    const root = '[data-testid="magnification-bar"]';
    const seen = await seenIn(page, root, 'button, [data-part="scale"]');
    expect(seen.length).toBeGreaterThan(0);
    expect(overlaps(seen)).toEqual([]);
    const stage = await page.getByTestId("slide-stage").boundingBox();
    const box = await magnification.boundingBox();
    expect(box?.x ?? 0).toBeGreaterThanOrEqual(stage?.x ?? 0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
      (stage?.x ?? 0) + (stage?.width ?? 0),
    );
    for (const item of seen) {
      expect(item.right, item.name).toBeLessThanOrEqual((box?.x ?? 0) + (box?.width ?? 0));
    }
  });
}
