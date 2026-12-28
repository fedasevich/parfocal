import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1440, height: 900 } });

const cameraOf = async (page: Page) => {
  const raw = (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "0,0,0";
  const [x = 0, y = 0, zoom = 0] = raw.split(",").map(Number);
  return { x, y, zoom };
};

async function settled(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await cameraOf(page));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return cameraOf(page);
}

async function openGuided(page: Page, object?: string) {
  const query = object ? `task=${rt14}&mode=guided&object=${object}` : `task=${rt14}&mode=guided`;
  await page.goto(`/projects/${p07}/slides/${a1}?${query}`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  return panel;
}

async function chooseZoomAround(page: Page, option: "Fit" | "Tight" | "Context") {
  await page.getByRole("tab", { name: "Display" }).click();
  const group = page.getByRole("radiogroup", { name: "Zoom around the object" });
  await group.getByRole("radio", { name: option }).click();
  await expect(group.getByRole("radio", { name: option })).toBeChecked();
  await page.getByRole("tab", { name: "Review" }).click();
}

async function skipToNext(panel: ReturnType<Page["getByTestId"]>) {
  const before = (await panel.getAttribute("data-current")) ?? "";
  await panel
    .page()
    .getByTestId("inspector-objects-foot")
    .getByRole("button", { name: /Skip for now/ })
    .click();
  await expect(panel).not.toHaveAttribute("data-current", before);
}

test("Zoom around the object reframes the current object between Fit, Context and Tight", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openGuided(page, "T1");
  const fit = await settled(page);

  await chooseZoomAround(page, "Context");
  const context = await settled(page);
  expect(context.zoom).toBeLessThan(fit.zoom - 0.1);

  await chooseZoomAround(page, "Fit");
  const backToFit = await settled(page);
  expect(backToFit.zoom).toBeCloseTo(fit.zoom, 1);

  await chooseZoomAround(page, "Tight");
  const tight = await settled(page);
  expect(tight.zoom).toBeGreaterThanOrEqual(fit.zoom);
  expect(tight.zoom).toBeGreaterThan(context.zoom + 0.1);
});

test("fallback framing after Whole slide follows Zoom around the object", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page, "T5");
  await settled(page);

  await page.getByTestId("stage-guided-view").getByRole("button", { name: "Whole slide" }).click();
  await settled(page);
  await chooseZoomAround(page, "Context");
  await skipToNext(panel);
  const nextContext = await settled(page);

  await page
    .getByTestId("inspector-objects-foot")
    .getByRole("button", { name: /Previous/ })
    .click();
  await expect(panel).toHaveAttribute("data-current", "T5");
  await settled(page);

  await page.getByTestId("stage-guided-view").getByRole("button", { name: "Whole slide" }).click();
  await settled(page);
  await chooseZoomAround(page, "Tight");
  await skipToNext(panel);
  const nextTight = await settled(page);

  expect(nextTight.zoom).toBeGreaterThan(nextContext.zoom + 0.3);
});

test("with Keep my zoom off, advancing follows Zoom around the object", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page, "T5");
  await settled(page);

  await page.getByRole("tab", { name: "Display" }).click();
  const keep = page.getByRole("switch", { name: /Keep my zoom on the next object/ });
  await expect(keep).toBeChecked();
  await keep.click();
  await expect(keep).not.toBeChecked();
  await page
    .getByRole("radiogroup", { name: "Zoom around the object" })
    .getByRole("radio", { name: "Context" })
    .click();
  await page.getByRole("tab", { name: "Review" }).click();
  await settled(page);

  await skipToNext(panel);
  const contextNext = await settled(page);

  await page
    .getByTestId("inspector-objects-foot")
    .getByRole("button", { name: /Previous/ })
    .click();
  await expect(panel).toHaveAttribute("data-current", "T5");
  await settled(page);

  await chooseZoomAround(page, "Tight");
  await settled(page);
  await skipToNext(panel);
  const tightNext = await settled(page);

  expect(tightNext.zoom).toBeGreaterThan(contextNext.zoom + 0.3);
});
