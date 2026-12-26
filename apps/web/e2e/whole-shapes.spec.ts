import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const a1 = "00000000-0000-4000-8005-000000000001";
const withResults = "00000000-0000-4000-8005-000000000005";
const samSet = "00000000-0000-4000-8006-000000000002";

type Point = { x: number; y: number };

const onBody = { x: 340, y: 310 };
const inHole = { x: 405, y: 250 };
const onIsland = { x: 460, y: 310 };
const onSecondPart = { x: 720, y: 250 };

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 150_000 });

async function serveWholeShapes(page: Page) {
  await page.addInitScript(() => {
    const box = (left: number, top: number, right: number, bottom: number) => [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
      [left, top],
    ];
    const outer = box(300, 150, 620, 470);
    const whole = {
      type: "MultiPolygon",
      coordinates: [[outer, box(380, 230, 540, 390)], [box(680, 200, 760, 300)]],
    };
    const island = box(435, 285, 485, 335);
    const flat = (ring: number[][]) => ring.slice(0, -1).flat();
    const shapeOf = (index: number) =>
      index === 0 ? { outline: flat(outer), whole } : { outline: flat(island), whole: null };
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const response = await original(input, init);
      const kind = /\/(objects|regions|shared-layer\/ai)(\?|$)/.exec(url)?.[1];
      if (kind === undefined || !response.ok) return response;
      const body = (await response.json()) as Record<string, unknown>;
      const field = kind === "regions" ? "regions" : "objects";
      const list = (body[field] ?? []) as { object?: string }[];
      const named = list.filter((item) => (item.object ?? "T").startsWith("T"));
      const regions = named.length < 2 ? list : named;
      const kept = regions.slice(0, 2).map((item, index) => {
        const { outline, whole: shape } = shapeOf(index);
        const geometry = shape ?? { type: "Polygon", coordinates: [island] };
        return kind === "shared-layer/ai"
          ? { ...item, geometry }
          : { ...item, outline, whole: shape };
      });
      body[field] = kept;
      if ("total" in body) body["total"] = kept.length;
      return new Response(JSON.stringify(body), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
}

async function ready(page: Page) {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 60_000,
  });
}

async function screenOf(page: Page, at: Point) {
  const host = page.getByTestId("slide-host");
  let last = "";
  let steady = 0;
  await expect
    .poll(
      async () => {
        const now = (await host.getAttribute("data-camera")) ?? "";
        steady = now !== "" && now === last ? steady + 1 : 0;
        last = now;
        return steady >= 3;
      },
      { intervals: [150] },
    )
    .toBe(true);
  const [x = 0, y = 0, zoom = 0] = last.split(",").map(Number);
  const box = (await host.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  return {
    x: box.x + box.width / 2 + (at.x - x) * 2 ** zoom,
    y: box.y + box.height / 2 + (at.y - y) * 2 ** zoom,
  };
}

async function clickSlide(page: Page, at: Point) {
  const spot = await screenOf(page, at);
  await page.mouse.click(spot.x, spot.y);
}

test("a click in the hole of a review region picks what lies there", async ({ page }, testInfo) => {
  await serveWholeShapes(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await ready(page);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await expect(page.getByTestId("review-object-outlines")).toHaveAttribute("data-objects", "2");
  const [ring, island] = await page.evaluate(async (path) => {
    const body = (await (await fetch(path)).json()) as { objects: { object: string }[] };
    return body.objects.map((item) => item.object);
  }, `/api/review-tasks/${rt14}/slides/${a1}/objects`);
  await page.keyboard.press("0");
  await clickSlide(page, onBody);
  await expect(panel).toHaveAttribute("data-current", ring ?? "");
  await page.screenshot({ path: testInfo.outputPath("review.png") });
  await clickSlide(page, onIsland);
  await expect(panel).toHaveAttribute("data-current", island ?? "");
  await clickSlide(page, onSecondPart);
  await expect(panel).toHaveAttribute("data-current", ring ?? "");
  await clickSlide(page, inHole);
  await expect(panel).toHaveAttribute("data-current", "");
  await page.keyboard.press("z");
  const peek = page.getByTestId("viewed-peek");
  await expect(peek).toBeVisible();
  const path = await peek.locator('[data-slot="peek-area"] path').first().getAttribute("d");
  expect(path?.match(/M/g)).toHaveLength(3);
  await expect(peek.locator('[data-slot="peek-area"] path').first()).toHaveAttribute(
    "fill-rule",
    "evenodd",
  );
  await page.screenshot({ path: testInfo.outputPath("peek.png") });
});

test("a click in the hole of a result set region does not pick it", async ({ page }) => {
  await serveWholeShapes(page);
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  await ready(page);
  const regions = page.locator(`[data-testid="result-set-regions"][data-set="${samSet}"]`);
  await expect(regions).toHaveAttribute("data-regions", "2", { timeout: 20_000 });
  await clickSlide(page, onSecondPart);
  await expect(regions).toHaveAttribute("data-picked", /:region:\d+$/);
  const ring = await regions.getAttribute("data-picked");
  const outline = page.getByTestId("picked-region-outline").first().locator("path");
  expect((await outline.getAttribute("d"))?.match(/M/g)).toHaveLength(3);
  await clickSlide(page, onIsland);
  await expect(regions).not.toHaveAttribute("data-picked", ring ?? "");
  await expect(regions).toHaveAttribute("data-picked", /:region:\d+$/);
  await clickSlide(page, inHole);
  await expect(regions).toHaveAttribute("data-picked", "");
});

test("the AI layer of an annotate task draws the hole and picks nothing in it", async ({
  page,
}, testInfo) => {
  await serveWholeShapes(page);
  await page.goto(`/projects/${p07}/slides/${withResults}?task=${annotateTask}&tab=objects&as=DH`);
  await ready(page);
  const layer = page.getByTestId("ai-layer");
  await expect(layer).toHaveAttribute("data-objects", "2", { timeout: 20_000 });
  const shape = layer.locator('path[data-testid="ai-object"]').first();
  expect((await shape.getAttribute("d"))?.match(/M/g)).toHaveLength(3);
  const ring = (await shape.getAttribute("data-object")) ?? "";
  await page.keyboard.press("v");
  await clickSlide(page, onBody);
  await expect(layer.locator(`path[data-object="${ring}"]`).first()).toHaveAttribute(
    "data-selected",
    "true",
  );
  await page.screenshot({ path: testInfo.outputPath("annotate.png") });
  await clickSlide(page, inHole);
  await expect(layer).toHaveAttribute("data-selected", "0");
});
