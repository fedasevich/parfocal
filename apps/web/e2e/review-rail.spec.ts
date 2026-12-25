import { expect, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const stage = (page: Page) => page.getByTestId("slide-stage");
const tool = (page: Page, name: string) =>
  page.locator('[data-slot="tool-rail"]').getByRole("button", { name, exact: true });

async function openReview(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await expect(stage(page)).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  await cameraAtRest(page);
}

const tools = [
  { name: "Pan (H)", key: "h", arms: "hand" },
  { name: "Measure (L)", key: "l", arms: "ruler" },
  { name: "Comment on an ID (C)", key: "c", arms: "comment" },
  { name: "Smart select (S)", key: "s", arms: "smart" },
  { name: "Select (V)", key: "v", arms: "select" },
];

test("each review rail tool is picked by its button and by its key", async ({ page }) => {
  await openReview(page);
  await expect(tool(page, "Select (V)")).toHaveAttribute("aria-pressed", "true");
  for (const via of ["click", "key"]) {
    for (const { name, key, arms } of tools) {
      if (via === "click") await tool(page, name).click();
      else await page.keyboard.press(key);
      await expect(tool(page, name)).toHaveAttribute("aria-pressed", "true");
      await expect(stage(page)).toHaveAttribute("data-tool", arms);
      await expect(
        page.locator('[data-slot="tool-rail"] [data-tool][aria-pressed="true"]'),
      ).toHaveCount(1);
    }
  }
});

test("a comment on empty tissue in Review is pinned where the click was and is listed in the Comments tab", async ({
  page,
}) => {
  await openReview(page);
  const box = await stage(page).boundingBox();
  if (box === null) throw new Error("the stage has no box");
  const at = { x: box.x + box.width * 0.46, y: box.y + box.height * 0.12 };
  const composer = page.getByTestId("pin-composer");
  const pins = page.locator('[data-slot="comment-pin"]');

  await tool(page, "Comment on an ID (C)").click();
  const before = await pins.count();
  await page.mouse.click(at.x, at.y);
  await expect(composer).toHaveAttribute("data-target", "point");
  await page.keyboard.press("Escape");
  await expect(composer).toHaveCount(0);
  await expect(pins).toHaveCount(before);
  await page.keyboard.press("Escape");
  await expect(stage(page)).toHaveAttribute("data-tool", "select");

  await page.keyboard.press("c");
  await page.mouse.click(at.x, at.y);
  await composer.getByRole("textbox").fill("Fold near the capsule edge");
  await page.keyboard.press("Enter");
  await expect(pins).toHaveCount(before + 1);
  const pin = await pins.and(page.locator('[data-tip="Fold near the capsule edge"]')).boundingBox();
  if (pin === null) throw new Error("the pin has no box");
  expect(Math.abs(pin.x - at.x)).toBeLessThan(2);
  expect(Math.abs(pin.y + pin.height - at.y)).toBeLessThan(2);
  await page.getByRole("tab", { name: /Comments/ }).click();
  await expect(
    page.locator('[data-slot="thread-card"]').filter({ hasText: "Fold near the capsule edge" }),
  ).toHaveCount(1);
});
