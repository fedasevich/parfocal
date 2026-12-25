import { expect, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const slide = `/projects/${p07}/slides/${a1}`;

test.use({ viewport: { width: 1440, height: 900 } });

const notice = (page: Page) => page.getByTestId("narrow-screen-notice");

async function ready(page: Page) {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
}

async function narrowAndWide(page: Page, noticed = true) {
  await page.setViewportSize({ width: 600, height: 900 });
  await expect(notice(page)).toHaveCount(noticed ? 1 : 0);
  if (noticed) await expect(page.getByTestId("slide-stage")).toBeHidden();
  else await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(notice(page)).toHaveCount(0);
  await ready(page);
}

async function writePinComment(page: Page, words: string) {
  const box = (await page.getByTestId("slide-stage").boundingBox()) ?? { x: 0, y: 0 };
  await page.keyboard.press("c");
  await cameraAtRest(page);
  await page.mouse.click(box.x + 600, box.y + 500);
  const composer = page.getByTestId("pin-composer");
  await expect(composer).toBeVisible();
  if ((await composer.getAttribute("data-target")) !== "point") {
    await composer.getByRole("button", { name: "Pin the point instead" }).click();
  }
  const field = page.getByRole("textbox", { name: "Comment at the pin" });
  await field.fill(words);
  return field;
}

test("a decision note being written survives a narrower window", async ({ page }) => {
  await page.goto(`${slide}?task=${rt14}`);
  await ready(page);
  await page.locator('[data-testid="object-row"][data-object="T3"]').getByRole("button").click();
  const foot = page.getByTestId("object-foot");
  await foot
    .getByRole("group", { name: "Your answer on T3" })
    .getByRole("button", { name: /Disagree/ })
    .click();
  await foot.getByRole("button", { name: /Add a note/ }).click();
  const field = page.getByRole("textbox", { name: "Note on your decision for T3" });
  await field.fill("Runs past the fold");
  await narrowAndWide(page);
  await expect(field).toHaveValue("Runs past the fold");
});

test("a comment being written survives a narrower window and can be sent", async ({ page }) => {
  await page.goto(`${slide}?task=${rt14}`);
  await ready(page);
  const field = await writePinComment(page, "Is this edge real?");
  await narrowAndWide(page);
  await expect(field).toHaveValue("Is this edge real?");
  await field.press("Enter");
  await expect(page.locator('[data-slot="comment-pin"]')).toHaveCount(1);
});

test("a text label being written survives a narrower window", async ({ page }) => {
  await page.goto(`${slide}?task=${rt14}&mode=annotate`);
  await ready(page);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-annotations", "loaded");
  const box = (await page.getByTestId("slide-stage").boundingBox()) ?? { x: 0, y: 0 };
  await page.keyboard.press("t");
  await cameraAtRest(page);
  await page.mouse.click(box.x + 600, box.y + 500);
  await page.getByTestId("text-draft").fill("Folded here");
  await narrowAndWide(page);
  await expect
    .poll(async () => {
      const draft = page.getByTestId("text-draft");
      if ((await draft.count()) > 0) return draft.inputValue();
      return (await page.getByTestId("text-shape").allTextContents()).join();
    })
    .toBe("Folded here");
});

test("a comment on a slide without a task survives a narrower window", async ({ page }) => {
  await page.goto(slide);
  await ready(page);
  const field = await writePinComment(page, "Is this edge real?");
  await narrowAndWide(page, false);
  await expect(field).toHaveValue("Is this edge real?");
});

test("the answer keys rest while the window is too narrow", async ({ page }) => {
  await page.goto(`${slide}?task=${rt14}&mode=guided`);
  await ready(page);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 20_000 });
  const first = (await panel.getAttribute("data-current")) ?? "";
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.setViewportSize({ width: 600, height: 900 });
  await expect(notice(page)).toBeVisible();
  await page.keyboard.press("k");
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await cameraAtRest(page);
  await expect(panel).toHaveAttribute("data-current", first);
  await page.keyboard.press("k");
  await expect(panel).not.toHaveAttribute("data-current", first);
});
