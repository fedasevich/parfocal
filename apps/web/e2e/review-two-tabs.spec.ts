import { expect, type Page, test } from "./a11y.ts";
import { settledCamera, slidePoint } from "./slide-point.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const base = `/api/review-tasks/${rt14}/slides/${a1}`;

type Spot = { x: number; y: number };
type Layer = {
  edits: { object: string; geometry: { coordinates: [number, number][][] } | null }[];
  versions: Record<string, number>;
};

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });

const editor = (page: Page) => page.getByTestId("outline-editor");
const banner = (page: Page) => page.getByTestId("conflict-notice");

const layerOf = (page: Page): Promise<Layer> =>
  page.evaluate(async (url) => (await (await fetch(`${url}/layer`)).json()) as Layer, base);

const ringNow = async (page: Page, object: string) =>
  (await layerOf(page)).edits.find((edit) => edit.object === object)?.geometry?.coordinates[0];

const otherTab: [number, number][] = [
  [770, 510],
  [830, 510],
  [830, 560],
  [770, 510],
];

async function editInOtherTab(page: Page, object: string) {
  const version = (await layerOf(page)).versions[object] ?? 0;
  const status = await page.evaluate(
    async ({ url, body }) => {
      const headers = { "content-type": "application/json" };
      return (await fetch(url, { method: "PUT", headers, body: JSON.stringify(body) })).status;
    },
    {
      url: `${base}/edits/${object}`,
      body: { geometry: { type: "Polygon", coordinates: [otherTab] }, version },
    },
  );
  expect(status).toBe(200);
}

async function openGuided(page: Page, object: string) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=${object}`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await expect(panel).toHaveAttribute("data-current", object);
  return panel;
}

async function movePoint(page: Page, dx: number, dy: number) {
  await settledCamera(page);
  if ((await editor(page).count()) === 0) {
    const edit = page.getByRole("button", { name: /^(Edit shape|Adjust the outline)$/ });
    if (await edit.first().isVisible()) await edit.first().click();
    else await page.keyboard.press("Enter");
  }
  await expect(editor(page)).toBeVisible();
  const box = await page.getByTestId("outline-point").first().boundingBox();
  const from: Spot = { x: (box?.x ?? 0) + 4, y: (box?.y ?? 0) + 4 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
  await page.mouse.up();
}

async function conflictOn(page: Page, object: string) {
  await openGuided(page, object);
  await editInOtherTab(page, object);
  await movePoint(page, -20, -14);
  await page.keyboard.press("Enter");
  await expect(banner(page)).toBeVisible();
  await expect(page.getByText(`New outline saved for ${object}.`)).toHaveCount(0, {
    timeout: 1500,
  });
  await expect(banner(page)).toContainText(`You changed ${object} in another tab and here`);
  await expect(page.getByTestId("conflict-preview")).toBeVisible();
  expect(await ringNow(page, object)).toEqual(otherTab);
}

test("an outline another tab also changed asks, and keep mine saves the one drawn here", async ({
  page,
}) => {
  await conflictOn(page, "T5");
  await page.screenshot({ path: "test-results/review-conflict.png" });
  await page.getByRole("button", { name: "Keep mine" }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(() => ringNow(page, "T5")).toHaveLength(5);
});

test("keep theirs shows the other tab's outline, and the next edit starts from it", async ({
  page,
}) => {
  await conflictOn(page, "T5");
  await page.getByRole("button", { name: "Keep theirs" }).click();
  await expect(banner(page)).toHaveCount(0);
  expect(await ringNow(page, "T5")).toEqual(otherTab);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=T5`);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-current", "T5");
  await movePoint(page, -10, -10);
  await expect(editor(page)).toHaveAttribute("data-points", "3");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await layerOf(page)).versions["T5"]).toBe(2);
  await expect(banner(page)).toHaveCount(0);
});

test("quick edits and undo in one tab never ask", async ({ page }) => {
  await openGuided(page, "T5");
  for (let round = 1; round <= 3; round += 1) {
    await movePoint(page, -8, -6);
    await page.keyboard.press("Enter");
    await expect(editor(page)).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Undo" }).last().click();
  await expect.poll(async () => (await layerOf(page)).versions["T5"]).toBe(4);
  await expect(banner(page)).toHaveCount(0);
});

test("a cell that is only a point is marked, framed and picked on the slide", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("parfocal.fake.point-cells", "1"));
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  const cells = await page.evaluate(async (url) => {
    const listed = (await (await fetch(`${url}/objects`)).json()) as {
      objects: { object: string; kind: string; outline: number[] | null }[];
    };
    return listed.objects.flatMap(({ object, kind, outline }) =>
      kind === "cell" && outline?.length === 2
        ? [{ object, x: outline[0] ?? 0, y: outline[1] ?? 0 }]
        : [],
    );
  }, base);
  const [first, second] = cells;
  if (first === undefined || second === undefined) throw new Error("the slide has no point cells");
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&object=${first.object}`);
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await expect(panel).toHaveAttribute("data-current", first.object);
  const camera = await settledCamera(page);
  expect(Math.hypot(camera.x - first.x, camera.y - first.y)).toBeLessThan(5);
  const shown = await page.getByTestId("review-object-outlines").getAttribute("data-shown");
  expect(JSON.parse(shown ?? "[]")).toContainEqual(
    expect.objectContaining({ part: "current", dot: 1 }),
  );
  await page.screenshot({ path: "test-results/review-point-cell.png" });
  const place = await slidePoint(page, second);
  await page.mouse.click(place.x, place.y);
  await expect(panel).toHaveAttribute("data-current", second.object);
});
