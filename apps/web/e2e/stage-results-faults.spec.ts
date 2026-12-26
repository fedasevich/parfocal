import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";
const samSet = "00000000-0000-4000-8006-000000000002";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

async function ready(page: Page) {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  return stage;
}

async function failFetch(page: Page, pattern: string, methods: readonly string[]) {
  await page.addInitScript(
    ([source, wanted]) => {
      const original = window.fetch.bind(window);
      const fault = { on: true, hits: 0 };
      Object.assign(window, { fault });
      window.fetch = async (input, init) => {
        const url = decodeURIComponent(input instanceof Request ? input.url : String(input));
        const method = init?.method ?? (input instanceof Request ? input.method : "GET");
        if (fault.on && wanted.includes(method) && new RegExp(source).test(url)) {
          fault.hits += 1;
          throw new TypeError("Failed to fetch");
        }
        return original(input, init);
      };
    },
    [pattern, methods] as const,
  );
}

const setFault = (page: Page, on: boolean) =>
  page.evaluate((next) => {
    (window as unknown as { fault: { on: boolean } }).fault.on = next;
  }, on);

const setCells = (page: Page) =>
  page.locator(`[data-testid="result-set-cells"][data-set="${samSet}"]`);

async function openGuided(page: Page, object: string) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=${object}`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 40_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await expect(panel).toHaveAttribute("data-current", object);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.waitForTimeout(1500);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("outline-editor")).toHaveAttribute("data-editing", object);
  return panel;
}

async function cutThrough(page: Page) {
  const boxes = await page.getByTestId("outline-point").evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }),
  );
  const xs = boxes.map((point) => point.x);
  const ys = boxes.map((point) => point.y);
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
  await page
    .getByTestId("shape-edit-bar")
    .getByRole("button", { name: "Split", exact: true })
    .click();
  await page.mouse.move(middle, Math.min(...ys) - 30);
  await page.mouse.down();
  await page.mouse.move(middle, Math.max(...ys) + 30, { steps: 16 });
  await page.mouse.up();
}

async function reshape(page: Page) {
  const point = await page.getByTestId("outline-point").first().boundingBox();
  if (point === null) throw new Error("No outline point");
  await page.mouse.move(point.x + point.width / 2, point.y + point.height / 2);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 30, { steps: 6 });
  await page.mouse.up();
  await page.getByTestId("shape-edit-bar").getByRole("button", { name: /^Done/ }).click();
}

test("a step of the object opacity does not draw the whole stage again", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH&tab=display`);
  const stage = await ready(page);
  await page.getByRole("tab", { name: "Display" }).click();
  const slider = page.getByRole("slider", { name: "Object opacity" });
  await slider.focus();
  await page.waitForTimeout(1500);
  const renders = await stage.evaluate(async (node) => {
    const held = node as unknown as Record<string, unknown>;
    const key = Object.keys(held).find((name) => name.startsWith("__reactProps$")) ?? "";
    let props = held[key];
    let count = 0;
    for (let step = 0; step < 5; step += 1) {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
      );
      for (let frame = 0; frame < 4; frame += 1) {
        await new Promise((next) => requestAnimationFrame(next));
        if (held[key] !== props) count += 1;
        props = held[key];
      }
    }
    return count;
  });
  await expect(slider).not.toHaveAttribute("aria-valuenow", "100");
  expect(renders).toBeLessThanOrEqual(1);
});

test("a pan does not measure the blocks around the minimap", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = { calls: 0 };
    Object.assign(window, { seen });
    const held = Element.prototype as unknown as Record<string, (selector: string) => unknown>;
    held["querySelectorAll"] = new Proxy(held["querySelectorAll"] ?? (() => null), {
      apply: (all, target, wanted: [string]) => {
        if (wanted[0].startsWith('[data-testid="stage-cells-grid"]')) seen.calls += 1;
        return Reflect.apply(all, target, wanted);
      },
    });
  });
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&as=LM`);
  await ready(page);
  await page.waitForTimeout(2500);
  const steps = 60;
  const calls = await page.evaluate(async (count) => {
    const held = window as unknown as {
      __parfocal: { jumpTo: (to: object) => void };
      seen: { calls: number };
    };
    held.__parfocal.jumpTo({ x: 400, y: 380, magnification: 20 });
    await new Promise((next) => setTimeout(next, 800));
    const before = held.seen.calls;
    for (let step = 0; step < count; step += 1) {
      held.__parfocal.jumpTo({ x: 400 + step * 4, y: 380, magnification: 20 });
      await new Promise((next) => requestAnimationFrame(next));
    }
    return held.seen.calls - before;
  }, steps);
  expect(calls).toBeLessThan(steps / 4);
});

test("the cells of a set come after the first request for them failed", async ({ page }) => {
  await failFetch(page, `${samSet}/cell-summary`, ["GET"]);
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  await ready(page);
  await expect(page.getByText(/^The cells of .* could not be loaded/)).toBeVisible();
  await setFault(page, false);
  await expect(setCells(page)).not.toHaveAttribute("data-drawn", "none", { timeout: 15_000 });
});

test("a split that could not be saved says so", async ({ page }) => {
  await failFetch(page, "/edits/T3/split", ["POST"]);
  await openGuided(page, "T3");
  await cutThrough(page);
  await expect(page.getByText(/^T3 could not be split/)).toBeVisible({ timeout: 5_000 });
});

test("a fix that could not be taken back stays on screen and says so", async ({ page }) => {
  await failFetch(page, "/edits/T3([?]|$)", ["DELETE"]);
  await openGuided(page, "T3");
  const outlines = page.getByTestId("review-object-outlines");
  await reshape(page);
  await expect(outlines).toHaveAttribute("data-reviewed", "T3");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText(/could not be taken back/)).toBeVisible({ timeout: 5_000 });
  await expect(outlines).toHaveAttribute("data-reviewed", "T3");
});

test("an undo waits for the save it takes back", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const order: string[] = [];
    Object.assign(window, { order });
    window.fetch = async (input, init) => {
      const url = decodeURIComponent(input instanceof Request ? input.url : String(input));
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (!/\/edits\/T3(\?|$)/.test(url)) return original(input, init);
      order.push(`${method} sent`);
      if (method === "PUT") await new Promise((next) => setTimeout(next, 2500));
      const answer = await original(input, init);
      order.push(`${method} answered`);
      return answer;
    };
  });
  await openGuided(page, "T3");
  await reshape(page);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  const order = () =>
    page.evaluate(() => (window as unknown as { order: string[] }).order.join(", "));
  await expect.poll(order).toMatch(/PUT answered/);
  await expect.poll(order).toBe("PUT sent, PUT answered, DELETE sent, DELETE answered");
  await expect(page.getByTestId("review-object-outlines")).toHaveAttribute("data-reviewed", "");
});

test("a step of the opacity of a set does not build its cells again", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = { rings: 0 };
    Object.assign(window, { seen });
    const held = Float32Array.prototype as unknown as Record<string, (from: number) => unknown>;
    held["subarray"] = new Proxy(held["subarray"] ?? (() => null), {
      apply: (cut, target, range: [number]) => {
        seen.rings += 1;
        return Reflect.apply(cut, target, range);
      },
    });
  });
  await page.goto(`/projects/${p07}/slides/${a1}?object=C5&as=DH`);
  await ready(page);
  await expect(setCells(page)).toHaveAttribute("data-drawn", "outlines", { timeout: 20_000 });
  await page.getByRole("tab", { name: "Display" }).click();
  const slider = page
    .locator(`[data-testid="result-set-card"][data-set="${samSet}"]`)
    .getByRole("slider");
  await slider.focus();
  const rings = () =>
    page.evaluate(() => (window as unknown as { seen: { rings: number } }).seen.rings);
  const settled = async () => {
    let last = -1;
    await expect(async () => {
      const now = await rings();
      const still = now === last;
      last = now;
      expect(still).toBe(true);
    }).toPass({ intervals: [500] });
    return last;
  };
  await page.keyboard.press("ArrowLeft");
  await expect(setCells(page)).toHaveAttribute("data-opacity", "90");
  const before = await settled();
  await page.keyboard.press("ArrowLeft");
  await expect(setCells(page)).toHaveAttribute("data-opacity", "80");
  await settled();
  expect((await rings()) - before).toBeLessThan(50);
});
