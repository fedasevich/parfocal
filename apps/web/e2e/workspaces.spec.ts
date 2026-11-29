import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const slideReady = 25_000;

test.describe.configure({ timeout: 90_000 });

async function openSlide(page: Page, search = "") {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page.getByTestId("slide-row").filter({ hasText: "tumor_044" }).click();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: slideReady,
  });
  if (search === "") return;
  const url = new URL(page.url());
  await page.goto(`${url.pathname}${search}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: slideReady,
  });
}

const stage = (page: Page) => page.getByTestId("slide-stage");
const cameraOf = (page: Page) => page.getByTestId("slide-host").getAttribute("data-camera");
async function settledCamera(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = (await cameraOf(page)) ?? "";
      const steady = now !== "" && now === last;
      last = now;
      return steady;
    })
    .toBe(true);
  return last;
}
const switchTo = (page: Page, name: "Look" | "Annotate") =>
  page.getByTestId("mode-switch").getByRole("radio", { name }).click();

async function dragAcross(page: Page) {
  const box = (await stage(page).boundingBox()) ?? { x: 0, y: 0, width: 800, height: 600 };
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + 360, { steps: 6 });
}

test("a slide with no task opens in Look with the short rail and a pan on drag", async ({
  page,
}) => {
  await openSlide(page);
  await expect(stage(page)).toHaveAttribute("data-workspace", "look");
  await expect(stage(page)).toHaveAttribute("data-drag", "pan");
  await expect(stage(page)).toHaveAttribute("data-tool", "select");
  await expect(page.locator("button[data-tool]")).toHaveCount(5);
  await expect(page.locator('button[data-tool="poly"]')).toHaveCount(0);
});

test("a slide with no task opens in Annotate with the full rail and a marquee when the address says annotate", async ({
  page,
}) => {
  await openSlide(page, "?mode=annotate");
  await expect(stage(page)).toHaveAttribute("data-workspace", "annotate");
  await expect(stage(page)).toHaveAttribute("data-drag", "marquee");
  await expect(stage(page)).toHaveAttribute("data-tool", "select");
  await expect(page.locator("button[data-tool]")).toHaveCount(14);
});

test("an annotate task opens in Annotate", async ({ page }) => {
  await openSlide(page, `?task=${annotateTask}`);
  await expect(page.getByTestId("case-header")).toContainText("Certainty re-read · CAMELYON v1.0");
  await expect(stage(page)).toHaveAttribute("data-workspace", "annotate");
  await expect(page.getByTestId("mode-switch")).toHaveCount(0);
});

test("a review task opens in Review with the short rail and a pan on drag", async ({ page }) => {
  await openSlide(page, `?task=${rt14}`);
  await expect(stage(page)).toHaveAttribute("data-workspace", "look");
  await expect(stage(page)).toHaveAttribute("data-drag", "pan");
  await expect(stage(page)).toHaveAttribute("data-tool", "select");
  await expect(page.locator("button[data-tool]")).toHaveCount(5);
  await expect(page.locator('button[data-tool="poly"]')).toHaveCount(0);
});

test("switching modes changes the rail and the drag but leaves the camera and the canvas alone", async ({
  page,
}) => {
  await openSlide(page, "?mode=annotate");
  await page.getByTestId("magnification-bar").hover();
  await page.getByRole("button", { name: "40×" }).click();
  await page.mouse.move(2, 2);
  const before = await settledCamera(page);
  const canvas = await stage(page).locator("canvas").elementHandle();

  await switchTo(page, "Look");
  await expect(stage(page)).toHaveAttribute("data-workspace", "look");
  await expect(page.locator("button[data-tool]")).toHaveCount(5);
  await expect(stage(page)).toHaveAttribute("data-tool", "select");
  await expect(page).toHaveURL(/mode=look/);
  expect(await cameraOf(page)).toBe(before);
  expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true);
  await expect(stage(page).locator("canvas")).toHaveCount(1);

  await switchTo(page, "Annotate");
  await expect(stage(page)).toHaveAttribute("data-workspace", "annotate");
  await expect(page.locator("button[data-tool]")).toHaveCount(14);
  await expect(stage(page)).toHaveAttribute("data-tool", "select");
  expect(await cameraOf(page)).toBe(before);
  expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true);
});

test("a drag pans in Look and draws a marquee without moving the camera in Annotate", async ({
  page,
}) => {
  await openSlide(page, "?mode=annotate");
  await page.getByTestId("magnification-bar").hover();
  await page.getByRole("button", { name: "40×" }).click();
  await page.mouse.move(2, 2);
  const start = await settledCamera(page);

  await dragAcross(page);
  await expect(page.getByTestId("select-marquee")).toHaveCount(1);
  await page.mouse.up();
  expect(await cameraOf(page)).toBe(start);

  await switchTo(page, "Look");
  await dragAcross(page);
  await expect(page.getByTestId("select-marquee")).toHaveCount(0);
  await page.mouse.up();
  await expect.poll(() => cameraOf(page)).not.toBe(start);
});

test("the Review rail ignores the drawing keys and the marker panel stays out of Review", async ({
  page,
}) => {
  await openSlide(page, "?mode=look");
  await page.keyboard.press("p");
  await expect(stage(page)).toHaveAttribute("data-tool", "select");
  await page.keyboard.press("l");
  await expect(stage(page)).toHaveAttribute("data-tool", "ruler");
  await page.keyboard.press("Escape");
  await expect(stage(page)).toHaveAttribute("data-tool", "select");
  await expect(page.getByTestId("count-panel")).toHaveCount(0);
});
