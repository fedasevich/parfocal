import { expect, type Page, test } from "./a11y.ts";
import { openCompare, openCompareOptions, stillEngineOn } from "./compare-open.ts";

test.use({ viewport: { width: 1440, height: 900 } });

type SlowImages = { on: boolean; held: number; release: () => void };

type Counted = { counts: Record<string, number>; stop: () => void };

async function countRenders(page: Page) {
  await page.evaluate(() => {
    const parts: Record<string, string> = {
      viewer: "main",
      stage: '[data-testid="slide-stage"]',
      crosshair: '[data-pane="right"] [data-slot="crosshair"]',
    };
    const counts: Record<string, number> = { viewer: 0, stage: 0, crosshair: 0 };
    const seen: Record<string, unknown> = {};
    let on = true;
    const look = () => {
      for (const [name, selector] of Object.entries(parts)) {
        const node = document.querySelector(selector) as Record<string, unknown> | null;
        const key =
          node === null ? undefined : Object.keys(node).find((k) => k.startsWith("__reactProps$"));
        const props = node === null || key === undefined ? undefined : node[key];
        if (seen[name] !== undefined && props !== seen[name])
          counts[name] = (counts[name] ?? 0) + 1;
        seen[name] = props;
      }
      if (on) requestAnimationFrame(look);
    };
    look();
    Object.assign(window, { counted: { counts, stop: () => (on = false) } });
  });
  return async () =>
    page.evaluate(() => {
      const { counts, stop } = (window as unknown as { counted: Counted }).counted;
      stop();
      return counts;
    });
}

async function scriptClock(page: Page) {
  const client = await page.context().newCDPSession(page);
  await client.send("Performance.enable");
  return async () => {
    const { metrics } = await client.send("Performance.getMetrics");
    return (metrics.find((item) => item.name === "ScriptDuration")?.value ?? 0) * 1000;
  };
}

async function readyPair(page: Page) {
  await openCompare(page);
  await expect(stillEngineOn(page, "right")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const left = await page.locator('[data-pane="left"]').boundingBox();
  if (left === null) throw new Error("no left pane");
  return left;
}

test("a pointer move over a compared slide draws the crosshair and not the whole viewer", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const left = await readyPair(page);
  await page.mouse.move(left.x + 100, left.y + 300);
  await page.waitForTimeout(500);
  const read = await countRenders(page);
  const clock = await scriptClock(page);
  const before = await clock();
  await page.mouse.move(left.x + 400, left.y + 500, { steps: 100 });
  await page.waitForTimeout(100);
  const spent = await clock();
  const counts = await read();
  test.info().annotations.push({
    type: "script ms per move",
    description: ((spent - before) / 100).toFixed(2),
  });
  expect(counts["crosshair"]).toBeGreaterThan(10);
  expect(counts["stage"]).toBeLessThanOrEqual(2);
  expect(counts["viewer"]).toBeLessThanOrEqual(2);
});

test("a wheel zoom in compare moves the other pane and does not draw the whole viewer", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const left = await readyPair(page);
  await page.mouse.move(left.x + 300, left.y + 400);
  await page.waitForTimeout(500);
  const read = await countRenders(page);
  const clock = await scriptClock(page);
  const before = await clock();
  for (let step = 0; step < 20; step += 1) {
    await page.mouse.wheel(0, step < 10 ? -60 : 60);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(400);
  const spent = await clock();
  const counts = await read();
  test.info().annotations.push({
    type: "script ms for the zoom",
    description: (spent - before).toFixed(0),
  });
  expect(counts["crosshair"]).toBeGreaterThan(5);
  expect(counts["viewer"]).toBeLessThanOrEqual(2);
});

test("an automatic line up that ends after another slide was picked is dropped", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const Plain = window.Image;
    let free: (() => void)[] = [];
    const slow = {
      on: false,
      held: 0,
      release: () => {
        slow.on = false;
        for (const go of free) go();
        free = [];
      },
    };
    Object.assign(window, { slowImages: slow });
    window.Image = class extends Plain {
      override set src(value: string) {
        if (!slow.on) {
          super.src = value;
          return;
        }
        slow.held += 1;
        free.push(() => {
          super.src = value;
        });
      }
      override get src() {
        return super.src;
      }
    };
  });
  await readyPair(page);
  await openCompareOptions(page);
  const puts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().endsWith("/api/me/setting-layers"))
      puts.push(request.postData() ?? "");
  });
  await page.evaluate(() => {
    (window as unknown as { slowImages: SlowImages }).slowImages.on = true;
  });
  await page.getByRole("button", { name: "Line up automatically" }).click();
  await expect(page.getByTestId("alignment-status")).toContainText("Comparing");
  await page.waitForFunction(
    () => (window as unknown as { slowImages: SlowImages }).slowImages.held >= 2,
  );
  const with0 = new URL(page.url()).searchParams.get("with");
  await page
    .locator('[data-pane="right"]')
    .getByRole("button", { expanded: false })
    .first()
    .click();
  const list = page.getByRole("listbox", { name: "Slide for the right side" });
  await list.getByRole("option", { selected: false }).last().click();
  await expect.poll(() => new URL(page.url()).searchParams.get("with")).not.toBe(with0);
  await page.evaluate(() => (window as unknown as { slowImages: SlowImages }).slowImages.release());
  await page.waitForTimeout(1500);
  expect(puts).toEqual([]);
  await openCompareOptions(page);
  await expect(page.getByTestId("alignment-status")).toContainText("Proposes a starting");
});

test("a cursor shared from compare is taken back when the pointer leaves the panes", async ({
  context,
}) => {
  test.setTimeout(120_000);
  const p07 = "00000000-0000-4000-8003-000000000007";
  const slide = "00000000-0000-4000-8005-000000000001";
  const anna = await context.newPage();
  await anna.goto(`/projects/${p07}/slides/${slide}?as=AK`);
  await expect(anna.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  const jan = await context.newPage();
  await jan.goto(`/projects/${p07}/slides/${slide}?layout=compare&as=JR`);
  await expect(jan.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect(jan.getByTestId("presence")).toHaveCount(1, { timeout: 5000 });
  await jan.getByTestId("share-cursor").click();
  const right = await jan.locator('[data-pane="right"]').boundingBox();
  if (right === null) throw new Error("no right pane");
  await jan.mouse.move(right.x + 200, right.y + 300, { steps: 4 });
  const mark = anna.getByTestId("shared-cursor");
  await expect(mark).toHaveCount(1, { timeout: 5000 });
  await jan.mouse.move(right.x + 200, 10);
  await expect(mark).toHaveCount(0, { timeout: 3000 });
});
