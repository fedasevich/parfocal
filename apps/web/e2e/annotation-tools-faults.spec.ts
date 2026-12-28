import { expect, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const byHand = "00000000-0000-4000-8005-000000000014";
const annotateTask = "00000000-0000-4000-8007-000000000021";

test.use({ viewport: { width: 1440, height: 900 } });

type Rule = { method: string; part: string; status: number; times: number; delay: number };

async function answer(page: Page, rules: Rule[]) {
  await page.addInitScript((given) => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url =
        typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const rule = given.find(
        (item) => item.times > 0 && item.method === method && new RegExp(item.part).test(url),
      );
      if (rule === undefined) return original(input, init);
      rule.times -= 1;
      if (rule.status > 0) {
        await new Promise((resolve) => setTimeout(resolve, rule.delay));
        return new Response(JSON.stringify({ title: "Refused", status: rule.status }), {
          status: rule.status,
          headers: { "content-type": "application/problem+json" },
        });
      }
      const response = await original(input, init);
      const log = window as unknown as { answers?: string[] };
      log.answers = [...(log.answers ?? []), await response.clone().text()];
      await new Promise((resolve) => setTimeout(resolve, rule.delay));
      return response;
    };
  }, rules);
}

async function openSlide(page: Page) {
  await page.goto(`/projects/${p07}/slides/${tumor044}`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  await switchToAnnotate(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded", { timeout: 15_000 });
  const box = await stage.boundingBox();
  if (box === null) throw new Error("The stage has no box");
  return { stage, box };
}

type Box = { x: number; y: number };

const pins = (page: Page) => page.locator('[data-slot="comment-pin"]');
const composer = (page: Page) => page.getByRole("textbox", { name: "Comment at the pin" });
const openComposer = (page: Page) => page.getByTestId("pin-composer");

async function startPin(page: Page, box: Box, x: number, y: number, text: string) {
  await page.mouse.click(box.x + x, box.y + y);
  await expect(openComposer(page)).toBeVisible();
  if ((await openComposer(page).getAttribute("data-target")) !== "point") {
    await page.getByRole("button", { name: "Pin the point instead" }).click();
  }
  await expect(composer(page)).toBeFocused();
  await composer(page).fill(text);
}

async function placePin(page: Page, box: Box) {
  await page.keyboard.press("c");
  await startPin(page, box, 600, 450, "Check this edge");
  await page.keyboard.press("Enter");
  await expect(pins(page)).toHaveCount(1);
  await expect(composer(page)).toHaveCount(0);
}

async function centreOf(page: Page) {
  const box = await pins(page).first().boundingBox();
  if (box === null) throw new Error("The pin is not on screen");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function pickedRectangle(page: Page, box: Box) {
  await page.keyboard.press("r");
  await page.mouse.move(box.x + 500, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 640, box.y + 400, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("polygon-shape")).toHaveCount(1);
  await page.keyboard.press("v");
  await page.mouse.click(box.x + 570, box.y + 350);
  await expect(page.getByTestId("select-outline")).toHaveCount(1);
}

const vertices = (page: Page) =>
  page.getByTestId("polygon-shape").first().getAttribute("data-vertices");

test("a pin dragged with one quick flick moves and opens nothing", async ({ page }) => {
  const { box } = await openSlide(page);
  await placePin(page, box);
  const before = await centreOf(page);
  await pins(page)
    .first()
    .evaluate((pin, at) => {
      for (const [type, dx] of [
        ["pointerdown", 0],
        ["pointermove", 80],
        ["pointerup", 80],
      ] as const) {
        pin.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: "mouse",
            button: type === "pointermove" ? -1 : 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: at.x + dx,
            clientY: at.y,
          }),
        );
      }
    }, before);
  await expect.poll(async () => (await centreOf(page)).x - before.x).toBeGreaterThan(70);
  await expect(page.getByTestId("pin-thread")).toHaveCount(0);
});

test("Enter on a comment pin opens its thread", async ({ page }) => {
  const { box } = await openSlide(page);
  await placePin(page, box);
  await pins(page).first().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("pin-thread")).toBeVisible();
});

test("a pin whose move is refused goes back and says so", async ({ page }) => {
  await answer(page, [
    { method: "PATCH", part: "/threads/", status: 403, times: 9, delay: 0 },
    { method: "PUT", part: "/threads/", status: 403, times: 9, delay: 0 },
    { method: "POST", part: "/threads/.*(move|pin)", status: 403, times: 9, delay: 0 },
  ]);
  const { box } = await openSlide(page);
  await placePin(page, box);
  const before = await centreOf(page);
  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  await page.mouse.move(before.x + 90, before.y, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByText("The pin could not be moved")).toBeVisible();
  expect(Math.abs((await centreOf(page)).x - before.x)).toBeLessThan(2);
});

test("a comment that failed says nothing about the next one", async ({ page }) => {
  await answer(page, [{ method: "POST", part: "/threads$", status: 403, times: 1, delay: 0 }]);
  const { box } = await openSlide(page);
  await page.keyboard.press("c");
  await startPin(page, box, 600, 450, "First");
  await page.keyboard.press("Enter");
  await expect(page.getByText("The thread did not save.")).toBeVisible();
  await page.keyboard.press("Escape");
  await startPin(page, box, 500, 350, "Second");
  await expect(page.getByText("The thread did not save.")).toHaveCount(0);
});

test("a comment saved late leaves the next one open with its words", async ({ page }) => {
  await answer(page, [{ method: "POST", part: "/threads$", status: 0, times: 1, delay: 1500 }]);
  const { box } = await openSlide(page);
  await page.keyboard.press("c");
  await startPin(page, box, 600, 450, "First");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await startPin(page, box, 500, 350, "Second");
  await expect(pins(page)).toHaveCount(1, { timeout: 5000 });
  await expect(composer(page)).toHaveValue("Second");
});

test("the arrow keys walk an open menu and leave the picked shape alone", async ({ page }) => {
  const { box } = await openSlide(page);
  await page.getByRole("button", { name: "Add a layer" }).click();
  await pickedRectangle(page, box);
  const before = await vertices(page);
  await page.getByRole("button", { name: "More actions for Layer 1" }).click();
  await expect(page.getByRole("menuitem").first()).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[role="menuitem"]:focus')).toHaveCount(1);
  expect(await vertices(page)).toBe(before);
});

test("Enter presses the button in focus while a shape is picked", async ({ page }) => {
  const { box } = await openSlide(page);
  await pickedRectangle(page, box);
  await page.getByRole("button", { name: "Add a layer" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("select-layer")).toHaveAttribute("data-editing", "");
  await expect(page.getByTestId("layers-tree").getByText("Layer 1")).toBeVisible();
});

test("Space and Enter press the button in focus while an outline is open", async ({ page }) => {
  const { box } = await openSlide(page);
  await page.keyboard.press("p");
  for (const [x, y] of [
    [500, 300],
    [640, 300],
    [600, 420],
  ] as const) {
    await page.mouse.click(box.x + x, box.y + y);
  }
  const draft = page.getByTestId("polygon-layer");
  await expect(draft).toHaveAttribute("data-drafting", "3");
  await page.getByRole("button", { name: "Add a layer" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("layers-tree").getByText("Layer 1")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("layers-tree").getByText("Layer 2")).toBeVisible();
  await expect(draft).toHaveAttribute("data-drafting", "3");
});

test("undo in the middle of a drag does not cut the shape off from its save", async ({ page }) => {
  const { stage, box } = await openSlide(page);
  await pickedRectangle(page, box);
  await expect(stage).toHaveAttribute("data-save-state", "saved");
  await page.mouse.move(box.x + 570, box.y + 350);
  await page.mouse.down();
  await page.mouse.move(box.x + 600, box.y + 370, { steps: 4 });
  await page.keyboard.press("Control+z");
  await page.mouse.move(box.x + 630, box.y + 390, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId("polygon-shape")).toHaveCount(1);
  await expect(stage).toHaveAttribute("data-save-state", "saved");
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(stage).toHaveAttribute("data-annotations", "loaded", { timeout: 40_000 });
  await expect(page.getByTestId("polygon-shape")).toHaveCount(1);
});

test("annotations that did not load are asked for again and it is said", async ({ page }) => {
  await answer(page, [
    { method: "GET", part: `/slides/${tumor044}/annotations`, status: 503, times: 1, delay: 0 },
  ]);
  await page.goto(`/projects/${p07}/slides/${tumor044}`);
  await expect(page.getByText("The annotations of this slide did not load.")).toBeVisible();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-annotations", "loaded", {
    timeout: 15_000,
  });
});

test("two quick layer edits in a shared task are both saved", async ({ page }) => {
  await answer(page, [
    { method: "PUT", part: "/shared-layer/groups", status: 0, times: 9, delay: 1500 },
  ]);
  await page.goto(`/projects/${p07}/slides/${byHand}?task=${annotateTask}&as=AK&tab=display`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-annotations", "loaded", { timeout: 40_000 });
  const add = page.getByRole("button", { name: "Add a layer" });
  await add.click();
  await page.waitForTimeout(700);
  await add.click();
  const saved = () =>
    page.evaluate(() => {
      const { answers = [] } = window as unknown as { answers?: string[] };
      return answers.some((text) => text.includes('"name":"Layer 2"'));
    });
  await expect.poll(saved, { timeout: 12_000 }).toBe(true);
  await expect(page.getByText("Someone else changed the groups")).toHaveCount(0);
});

test("the comment window stays on the slide when a pin is set at its edge", async ({ page }) => {
  const { box, stage } = await openSlide(page);
  const size = await stage.boundingBox();
  if (size === null) throw new Error("The stage has no box");
  await page.keyboard.press("c");
  await page.mouse.click(box.x + size.width - 60, box.y + size.height * 0.6);
  const shown = await openComposer(page).boundingBox();
  if (shown === null) throw new Error("The window is not on screen");
  expect(shown.x + shown.width).toBeLessThanOrEqual(size.x + size.width);
  expect(shown.y + shown.height).toBeLessThanOrEqual(size.y + size.height);
});

test("a click after Smart select failed to start tries again", async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("parfocal.stale-chunk-reload", String(Date.now())),
  );
  let down = true;
  await page
    .context()
    .route(/fake-sam|smart-services-real/, (route) => (down ? route.abort() : route.continue()));
  const { stage, box } = await openSlide(page);
  await page.keyboard.press("s");
  await expect(stage).toHaveAttribute("data-tool", "smart");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  const layer = page.getByTestId("smart-layer");
  await expect(layer).toHaveAttribute("data-phase", "failed");
  down = false;
  await page.mouse.click(x, y);
  await expect(layer).toHaveAttribute("data-queued", "0", { timeout: 8000 });
  await expect(layer).toHaveAttribute("data-points", "1", { timeout: 8000 });
});
