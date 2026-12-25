import { expect, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

const covered = (page: Page) =>
  page.evaluate(() => {
    const notice = document
      .querySelector('[data-slot="undo-toast-host"] [data-slot="toast"]')
      ?.getBoundingClientRect();
    if (notice === undefined) return ["no notice"];
    return [...document.querySelectorAll<HTMLElement>("button, a[href], input")]
      .filter(
        (node) => node.closest('[data-slot="undo-toast-host"], [data-testid="pin-layer"]') === null,
      )
      .filter((node) => node.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .filter((node) => {
        const box = node.getBoundingClientRect();
        return (
          box.left < notice.right &&
          box.right > notice.left &&
          box.top < notice.bottom &&
          box.bottom > notice.top
        );
      })
      .map((node) => node.getAttribute("aria-label") ?? node.textContent);
  });

for (const layout of ["Left rail", "Bottom dock"]) {
  for (const mode of ["review", "guided"]) {
    for (const width of [1024, 1280]) {
      test(`the Undo notice covers no control in ${mode} at ${width} pixels, tools as ${layout}`, async ({
        page,
      }) => {
        test.setTimeout(60_000);
        await page.setViewportSize({ width, height: 720 });
        await page.goto("/settings/layout");
        const radio = page
          .getByRole("dialog", { name: "Settings" })
          .getByRole("radiogroup", { name: "Tools" })
          .getByRole("radio", { name: layout });
        await radio.click();
        await expect(radio).toBeChecked();
        await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=${mode}&object=T5`);
        await expect(page.getByTestId("stage-review-objects")).toHaveAttribute(
          "data-current",
          "T5",
          { timeout: 25_000 },
        );
        if (width === 1024) {
          await expect(page.getByRole("button", { name: "Whole slide" })).toBeVisible();
        }
        await cameraAtRest(page);
        await page.keyboard.press("x");
        const notice = page.locator('[data-slot="undo-toast-host"] [data-slot="toast"]');
        await expect(notice).toContainText("T5: disagree");
        await expect.poll(() => covered(page)).toEqual([]);
        await expect(notice).toBeVisible();
      });
    }
  }
}
