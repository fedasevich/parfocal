import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const byHand = "00000000-0000-4000-8005-000000000014";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

test("an outline drawn before the saved annotations load stays on the slide", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const held = new Promise<void>((resolve) => {
      Object.assign(window, { releaseLayer: resolve });
    });
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : (init?.method ?? "GET");
      if (method === "GET" && /\/shared-layer(\?|$)/.test(url)) await held;
      return original(input, init);
    };
  });
  await page.goto(`/projects/${p07}/slides/${byHand}?task=${annotateTask}&tab=objects&as=DH`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(stage).toHaveAttribute("data-annotations", "loading");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
  await page.keyboard.press("r");
  await expect(stage).toHaveAttribute("data-tool", "rectangle");
  await page.mouse.move(box.x + 300, box.y + 250);
  await page.mouse.down();
  await page.mouse.move(box.x + 460, box.y + 330, { steps: 5 });
  await page.mouse.up();
  const shapes = page.getByTestId("polygon-shape");
  await expect(shapes).toHaveCount(1);
  await expect(stage).toHaveAttribute("data-save-state", "saved");

  await page.evaluate(() => (window as unknown as { releaseLayer: () => void }).releaseLayer());
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await expect(shapes).toHaveCount(1);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(shapes).toHaveCount(0);
});
