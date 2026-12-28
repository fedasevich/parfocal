import { expect, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

const review = `/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`;

const slideOf = (url: string) => /slides\/([^/?]+)/.exec(url)?.[1] ?? "";

async function ready(page: Page) {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 40_000,
  });
  await cameraAtRest(page);
}

async function cameraOf(page: Page) {
  const text = (await page.getByTestId("slide-host").first().getAttribute("data-camera")) ?? "";
  const [x = Number.NaN, y = Number.NaN, zoom = Number.NaN] = text.split(",").map(Number);
  return { x, y, zoom };
}

async function expectCamera(page: Page, wanted: { x: number; y: number; zoom: number }) {
  const now = await cameraOf(page);
  expect(Math.abs(now.x - wanted.x)).toBeLessThan(0.5);
  expect(Math.abs(now.y - wanted.y)).toBeLessThan(0.5);
  expect(Math.abs(now.zoom - wanted.zoom)).toBeLessThan(0.01);
}

test("the More menu in the annotate top bar opens settings from an item", async ({ page }) => {
  await page.goto("/prototype");
  await page
    .getByRole("list", { name: "Screens" })
    .getByRole("link", { name: "Annotate workspace · Auto region", exact: true })
    .click();
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem", { name: /Keyboard shortcuts/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /second opinion/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: /Keyboard shortcuts/ }).click();
  await expect(page).toHaveURL(/settings=shortcuts/);
});

test("the adjudicator's slide chip lists the slides queued for them", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/adjudicate`);
  await page.getByRole("button", { name: /^A1/ }).first().click();
  const queued = page.getByRole("dialog", { name: "Slides with objects queued for you" });
  await expect(queued).toContainText("Slides with objects for you");
  await queued.getByRole("button", { name: /^A1/ }).click();
  await expect(queued).toHaveCount(0);
});

test("a slide comes back at the view it was left in, by Q and E and after a reload, unless the address names an object", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto(review);
  await ready(page);
  const whole = await cameraOf(page);
  const box = await page.getByTestId("slide-stage").boundingBox();
  if (box === null) throw new Error("the stage has no box");
  await page.mouse.move(box.x + 300, box.y + 250);
  await page.mouse.wheel(0, -500);
  await cameraAtRest(page);
  const left = await cameraOf(page);
  expect(left.zoom).toBeGreaterThan(whole.zoom + 0.3);

  await page.keyboard.press("e");
  await expect.poll(() => slideOf(page.url())).not.toBe(a1);
  await ready(page);
  await page.keyboard.press("q");
  await expect.poll(() => slideOf(page.url())).toBe(a1);
  await ready(page);
  await expectCamera(page, left);

  await page.goto(review);
  await ready(page);
  await expectCamera(page, left);

  await page.goto(`${review}&object=T4`);
  await ready(page);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-current", "T4");
  expect(Math.abs((await cameraOf(page)).x - left.x)).toBeGreaterThan(20);
});

async function switchPinnedStrip(page: Page) {
  await page.goto("/settings/layout");
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" && response.url().includes("/api/me/setting-layers"),
  );
  await page.getByRole("switch", { name: "Pinned slide strip" }).click();
  expect((await saved).status()).toBe(200);
}

test("the pinned slide strip is off until the setting turns it on, and a click opens a slide", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const strip = page.getByRole("navigation", { name: "Slides of this folder" });
  await page.goto(review);
  await ready(page);
  await expect(strip).toHaveCount(0);
  await switchPinnedStrip(page);
  await page.goto(review);
  await expect(strip.locator('[aria-current="true"]')).toHaveText(/^A1/);
  await strip.locator("button:not([aria-current])").first().click();
  await expect.poll(() => slideOf(page.url())).not.toBe(a1);
  await switchPinnedStrip(page);
  await page.goto(review);
  await ready(page);
  await expect(strip).toHaveCount(0);
});
