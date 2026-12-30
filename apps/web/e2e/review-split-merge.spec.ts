import { expect, type Locator, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

type Point = { x: number; y: number };

type Listed = { object: string; outline: number[]; whole?: unknown };

test.use({ viewport: { width: 1440, height: 900 } });

async function openOn(page: Page, object: string) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=${object}`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await expect(panel).toHaveAttribute("data-current", object);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("outline-editor")).toHaveAttribute("data-editing", object);
  return panel;
}

async function handlesNow(page: Page): Promise<Point[]> {
  const found = page.getByTestId("outline-point");
  await expect(found.first()).toBeVisible();
  const points: Point[] = [];
  for (const handle of await found.all()) {
    const box = await handle.boundingBox();
    if (box !== null) points.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  return points;
}

async function handles(page: Page): Promise<Point[]> {
  let last = await handlesNow(page);
  for (let turn = 0; turn < 40; turn += 1) {
    await page.waitForTimeout(200);
    const next = await handlesNow(page);
    const still = next.every(
      (point, index) =>
        Math.abs(point.x - (last[index]?.x ?? 0)) < 0.5 &&
        Math.abs(point.y - (last[index]?.y ?? 0)) < 0.5,
    );
    if (still && next.length === last.length) return next;
    last = next;
  }
  throw new Error("The camera did not come to rest");
}

async function drag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 16 });
  await page.mouse.up();
}

const posted = (page: Page, method: string, ending: string) =>
  page.waitForRequest(
    (request) =>
      request.method() === method &&
      decodeURIComponent(new URL(request.url()).pathname).endsWith(ending),
  );

test("a reviewer splits a region along a drawn line and undoing the split brings it back", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const panel = await openOn(page, "T3");
  const points = await handles(page);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
  const bar = panel.getByTestId("shape-edit-bar");
  await bar.getByRole("radio", { name: "Split" }).click();
  await expect(bar).toHaveAttribute("data-tool", "cut");

  const split = posted(page, "POST", "/edits/T3/split");
  await drag(page, { x: middle, y: Math.min(...ys) - 30 }, { x: middle, y: Math.max(...ys) + 30 });
  const body = (await split).postDataJSON() as { parts: { geometry: { type: string } }[] };
  expect(body.parts).toHaveLength(2);
  expect(body.parts.map((part) => part.geometry.type)).toEqual(["Polygon", "Polygon"]);

  const outlines = page.getByTestId("review-object-outlines");
  await expect(outlines).toHaveAttribute("data-reviewed", "T3a T3b");
  await expect(outlines).toHaveAttribute("data-dimmed", /\bT3\b/);
  const fate = panel.getByTestId("shape-fate-bar");
  await expect(fate).toContainText("T3 is split into T3a, T3b.");

  const cleared = posted(page, "DELETE", "/edits/T3");
  await fate.getByRole("button", { name: "Undo the split" }).click();
  await cleared;
  await expect(outlines).toHaveAttribute("data-reviewed", "");
  await expect(fate).toHaveCount(0);
});

for (const [way, key] of [
  ["finished", "Enter"],
  ["left for the next region", "j"],
] as const) {
  test(`a new outline of a region with a hole keeps the hole when it is ${way}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        const response = await original(input, init);
        if (!/\/slides\/[^/]+\/objects(\?|$)/.test(url)) return response;
        const body = (await response.json()) as { objects: Listed[] };
        for (const item of body.objects) {
          if (item.object !== "T3") continue;
          const xs = item.outline.filter((_, index) => index % 2 === 0);
          const ys = item.outline.filter((_, index) => index % 2 === 1);
          const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
          const [x, y] = [middle(xs), middle(ys)];
          const outer = xs.map((left, index) => [left, ys[index] ?? 0]);
          const hole = [
            [x, y],
            [x, y + 4],
            [x + 4, y + 4],
            [x + 4, y],
            [x, y],
          ];
          item.whole = { type: "Polygon", coordinates: [[...outer, outer[0] ?? []], hole] };
        }
        return new Response(JSON.stringify(body), {
          status: response.status,
          headers: response.headers,
        });
      };
    });
    await openOn(page, "T3");
    const points = await handles(page);
    const corner = points.reduce((best, point) =>
      point.x + point.y > best.x + best.y ? point : best,
    );
    const saved = posted(page, "PUT", "/edits/T3");
    await drag(page, corner, { x: corner.x + 12, y: corner.y + 12 });
    await page.keyboard.press(key);
    const body = (await saved).postDataJSON() as { geometry: { coordinates: unknown[][] } };
    expect(body.geometry.coordinates).toHaveLength(2);
    expect(body.geometry.coordinates[1]).toHaveLength(5);
  });
}

const openNow = async (submit: Locator) =>
  Number(
    /(\d+) objects are still open/.exec(
      (await submit.locator("xpath=preceding-sibling::span[1]").textContent()) ?? "",
    )?.[1],
  );

async function readyToMerge(page: Page) {
  const panel = await openOn(page, "T4");
  const points = await handles(page);
  const left = Math.min(...points.map((point) => point.x));
  const right = Math.max(...points.map((point) => point.x));
  const scale = (right - left) / 120;
  const toScreen = (x: number, y: number, origin: Point) => ({
    x: origin.x + (x - 180) * scale,
    y: origin.y + (y - 480) * scale,
  });
  const corner = points.reduce((best, point) =>
    point.x + point.y > best.x + best.y ? point : best,
  );
  const origin = { x: corner.x - 120 * scale, y: corner.y - 80 * scale };
  const reshaped = posted(page, "PUT", "/edits/T4");
  await drag(page, corner, toScreen(480, 500, origin));

  const bar = panel.getByTestId("shape-edit-bar");
  await bar.getByRole("radio", { name: "Merge" }).click();
  await reshaped;
  await expect(bar).toHaveAttribute("data-tool", "merge");
  const other = page.locator('[data-testid="ai-object"][data-object="T3"]');
  const view = page.viewportSize() ?? { width: 1440, height: 900 };
  for (let turn = 0; turn < 4; turn += 1) {
    const box = await other.boundingBox();
    const shown = box !== null && box.x > 0 && box.y > 0 && box.x + box.width < view.width * 0.6;
    if (shown) break;
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.waitForTimeout(600);
  }
  const target = await other.boundingBox();
  if (target === null) throw new Error("T3 is not drawn");
  await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
  return { panel, merge: bar.getByRole("button", { name: "Merge 2 regions" }) };
}

test("a reviewer merges two touching regions and undoing the merge brings both back", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const { panel, merge } = await readyToMerge(page);
  const merged = posted(page, "POST", "/merges");
  await merge.click();
  const body = (await merged).postDataJSON() as { objects: string[]; geometry: { type: string } };
  expect([...body.objects].sort()).toEqual(["T3", "T4"]);
  expect(body.geometry.type).toBe("Polygon");

  const outlines = page.getByTestId("review-object-outlines");
  await expect(outlines).toHaveAttribute("data-reviewed", "T3");
  const fate = panel.getByTestId("shape-fate-bar");
  await expect(fate).toContainText("T4 is merged into T3.");

  const cleared = posted(page, "DELETE", "/edits/T3");
  await fate.getByRole("button", { name: "Undo the merge" }).click();
  await cleared;
  await expect(outlines).toHaveAttribute("data-reviewed", "T4");
  await expect(fate).toHaveCount(0);
});

test("two quick presses on the merge button send one merge", async ({ page }) => {
  test.setTimeout(120_000);
  let sent = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/merges")) sent += 1;
  });
  const { panel, merge } = await readyToMerge(page);
  await merge.dblclick();
  await expect(panel.getByTestId("shape-fate-bar")).toContainText("T4 is merged into T3.");
  await expect(page.getByText(/^2 regions merged into T3/)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.getByText(/could not be merged/)).toHaveCount(0);
  expect(sent).toBe(1);
});

test("a merge waits for the outline that is still being saved", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const log: string[] = [];
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    Object.assign(window, { editLog: log, releaseOutline: () => release() });
    window.fetch = async (input, init) => {
      const url = decodeURIComponent(input instanceof Request ? input.url : String(input));
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (method === "POST" && url.endsWith("/merges")) log.push("merge sent");
      if (method !== "PUT" || !url.endsWith("/edits/T4")) return original(input, init);
      log.push("outline sent");
      const response = await original(input, init);
      await released;
      log.push("outline answered");
      return response;
    };
  });
  const { panel, merge } = await readyToMerge(page);
  await merge.click();
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as unknown as { releaseOutline: () => void }).releaseOutline());
  await expect(panel.getByTestId("shape-fate-bar")).toContainText("T4 is merged into T3.");
  const log = await page.evaluate(() => (window as unknown as { editLog: string[] }).editLog);
  expect(log).toEqual(["outline sent", "outline answered", "merge sent"]);
});

test("a region merged into another is not asked about until the merge is undone", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const response = await original(input, init);
      if (method !== "GET" || !new URL(url, location.href).pathname.endsWith("/decisions")) {
        return response;
      }
      const all = (await response.json()) as { object: string }[];
      return Response.json(all.filter((decision) => decision.object !== "T4"));
    };
  });
  const { panel, merge } = await readyToMerge(page);
  const list = panel.getByRole("group", { name: "Objects" });
  const submit = page.getByTestId("top-submit");
  const before = await openNow(submit);
  await expect(list.getByRole("button", { name: /^T4\b/ })).toHaveCount(1);

  await merge.click();
  await expect(panel).toHaveAttribute("data-current", "T3");
  await expect(list.getByRole("button", { name: /^T4\b/ })).toHaveCount(0);
  await expect(list.getByRole("button", { name: /^T3\b/ })).toHaveCount(1);
  await expect.poll(() => openNow(submit)).toBe(before - 1);

  await page.reload();
  await expect(panel).toHaveAttribute("data-current", "T3", { timeout: 25_000 });
  await expect(list.getByRole("button", { name: /^T4\b/ })).toHaveCount(0);

  const fate = panel.getByTestId("shape-fate-bar");
  await expect(fate).toContainText("T4 is merged into T3.");
  await fate.getByRole("button", { name: "Undo the merge" }).click();
  await expect(fate).toHaveCount(0);
  await expect(list.getByRole("button", { name: /^T4\b/ })).toHaveCount(1);
  await expect.poll(() => openNow(submit)).toBe(before);
});
