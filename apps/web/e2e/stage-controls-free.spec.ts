import { expect, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

async function chooseTools(page: Page, label: "Left rail" | "Bottom dock") {
  await page.goto("/settings/layout");
  const radio = page
    .getByRole("dialog", { name: "Settings" })
    .getByRole("radiogroup", { name: "Tools" })
    .getByRole("radio", { name: label });
  await radio.click();
  await expect(radio).toBeChecked();
}

const coveredControls = (page: Page) =>
  page.evaluate(() => {
    const body = document.querySelector('[data-slot="viewer-body"]');
    if (body === null) throw new Error("no viewer");
    const nameOf = (element: Element | null) => {
      const named = element?.closest("[aria-label], [title], [data-testid], [data-slot]");
      return (
        named?.getAttribute("aria-label") ??
        named?.getAttribute("title") ??
        named?.getAttribute("data-testid") ??
        named?.getAttribute("data-slot") ??
        "?"
      );
    };
    const onTheSlide =
      '[data-testid="pin-layer"], [data-testid="sample-chip"], [data-testid="slide-host"]';
    const found: string[] = [];
    for (const control of body.querySelectorAll<HTMLElement>("button, a[href], input")) {
      if (!control.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const box = control.getBoundingClientRect();
      if (box.width < 4 || box.height < 4) continue;
      if (control.closest(`[data-testid="stage-inspector"], ${onTheSlide}`) !== null) continue;
      const covering = new Set<string>();
      for (const across of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        for (const down of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const top = document.elementFromPoint(
            box.x + box.width * across,
            box.y + box.height * down,
          );
          if (top !== null && (control.contains(top) || top.contains(control))) continue;
          if (top === null || top.closest(onTheSlide) !== null) continue;
          covering.add(nameOf(top));
        }
      }
      if (covering.size > 0) {
        found.push(`${nameOf(control)} is covered by ${[...covering].join(" and ")}`);
      }
    }
    return found;
  });

const sizes = [1024, 1280, 1440].flatMap((width) =>
  [720, 900].map((height) => ({ width, height })),
);

for (const layout of ["Left rail", "Bottom dock"] as const) {
  test(`with the tools as ${layout} no control lies on another in Review with the ruler`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await chooseTools(page, layout);
    const seen: Record<string, string[]> = {};
    await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
    await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
      timeout: 30_000,
    });
    for (const size of sizes) {
      await page.setViewportSize(size);
      for (const tool of ["Pan", "Measure"]) {
        await page.getByRole("button", { name: new RegExp(`^${tool} \\(`) }).click({ force: true });
        await page.mouse.move(size.width / 2, size.height / 2);
        await page.waitForTimeout(500);
        const covered = await coveredControls(page);
        if (covered.length > 0) seen[`${size.width} by ${size.height}, ${tool}`] = covered;
      }
    }
    expect(seen).toEqual({});
  });
}

test("a comment that is off the stage is not a hidden button behind the tool rail", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review&object=T5`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await cameraAtRest(page);
  await page.keyboard.press("l");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-tool", "ruler");
  await expect(page.locator('[data-slot="comment-anchor"]').first()).toBeAttached();
  const reaching = () =>
    page.evaluate(() => {
      const stage = document.querySelector('[data-testid="slide-stage"]')?.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('[data-slot="comment-anchor"]')]
        .filter((mark) => mark.checkVisibility({ visibilityProperty: true }))
        .filter((mark) => mark.getBoundingClientRect().left < (stage?.left ?? 0))
        .map((mark) => mark.getAttribute("aria-label"));
    });
  await expect.poll(reaching).toEqual([]);
});
