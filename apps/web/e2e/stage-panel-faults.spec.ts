import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const rt14 = "00000000-0000-4000-8007-000000000014";
const annotateTask = "00000000-0000-4000-8007-000000000021";

test.use({ viewport: { width: 1440, height: 900 } });

async function ready(page: Page) {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  return stage;
}

async function failFetch(page: Page, pattern: string, how: "lost" | "hold" | "finished") {
  await page.addInitScript(
    ([source, mode]) => {
      const original = window.fetch.bind(window);
      const fault = { on: true };
      Object.assign(window, { fault });
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        const hit = new RegExp(source ?? "").test(url);
        if (hit && mode === "lost" && fault.on) throw new TypeError("Failed to fetch");
        while (hit && mode === "hold" && fault.on) {
          await new Promise((next) => setTimeout(next, 50));
        }
        const answer = await original(input, init);
        if (!hit || mode !== "finished" || fault.on || !answer.ok) return answer;
        const body = (await answer.json()) as object;
        return new Response(JSON.stringify({ ...body, state: "ready" }), {
          status: 200,
          headers: answer.headers,
        });
      };
    },
    [pattern, how],
  );
}

const endFault = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { fault: { on: boolean } }).fault.on = false;
  });

test("an export that loses the connection says so", async ({ page }) => {
  test.setTimeout(60_000);
  await failFetch(page, "/export\\b|exports?\\?", "lost");
  await page.goto(`/projects/${p07}/slides/${tumor044}?task=${annotateTask}&tab=objects&as=DH`);
  await ready(page);
  await page.getByTestId("export-menu").click();
  await page.getByTestId("export-geojson").click();
  await expect(page.getByText("The export could not be made")).toBeVisible({ timeout: 5_000 });
});

test("the switch to be told when the AI is ready shows a notification", async ({ page }) => {
  test.setTimeout(60_000);
  await failFetch(page, "/ai-progress", "finished");
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&issue=running`);
  await ready(page);
  const reading = page.getByTestId("stage-ai-reading");
  await expect(reading).toHaveAttribute("data-state", "running", { timeout: 15_000 });
  await reading.getByText("Tell me when it is ready").click();
  await endFault(page);
  await expect(reading).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  await expect(
    page.locator("[data-slot=toast], [data-testid=undo-toast]").filter({
      hasText: "The AI finished reading this slide.",
    }),
  ).toBeVisible({ timeout: 3_000 });
});

test("the comments tab does not say there are no threads while they load", async ({ page }) => {
  test.setTimeout(60_000);
  await failFetch(page, "/threads", "hold");
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&tab=comments&as=LM`);
  await ready(page);
  const comments = page.getByTestId("stage-comments");
  await expect(comments).toBeVisible();
  await expect(comments.locator("[data-slot=threads-empty]")).toHaveCount(0);
  await expect(comments.getByRole("status")).toBeVisible();
  await endFault(page);
  await expect(comments.getByRole("status")).toHaveCount(0, { timeout: 10_000 });
});

test("someone who may only look cannot clear the shapes of an annotate task", async ({ page }) => {
  test.setTimeout(90_000);
  const slide = `/projects/${p07}/slides/${tumor044}?task=${annotateTask}&tab=objects`;
  await page.goto(slide);
  const stage = await ready(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
  await page.keyboard.press("l");
  await page.mouse.move(box.x + 300, box.y + 600);
  await page.mouse.down();
  await page.mouse.move(box.x + 500, box.y + 600, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId("clear-annotations")).toBeVisible();
  await expect(stage).toHaveAttribute("data-save-state", "saved");
  await page.goto(`${slide}&issue=unassigned`);
  await ready(page);
  await expect(stage).toHaveAttribute("data-access", "read-only", { timeout: 15_000 });
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await expect(page.getByTestId("measurement-row").first()).toBeVisible();
  await expect(page.getByTestId("clear-annotations")).toHaveCount(0);
});

type Spot = { x: number; y: number };

async function restingPoints(page: Page): Promise<Spot[]> {
  const read = () =>
    page.getByTestId("outline-point").evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
      }),
    );
  let last = await read();
  await expect
    .poll(
      async () => {
        const next = await read();
        const same = next.length > 0 && JSON.stringify(next) === JSON.stringify(last);
        last = next;
        return same;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return last;
}

async function openOutline(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("outline-editor")).toBeVisible();
  return restingPoints(page);
}

test("Space and a drag over an open outline move the view and not the outline", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const points = await openOutline(page);
  const middle = {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
  const host = page.getByTestId("slide-host");
  const before = await host.getAttribute("data-camera");
  const undo = page.getByTestId("outline-tools").getByRole("button", { name: "Undo" });
  await expect(undo).toBeDisabled();
  await page.mouse.move(middle.x, middle.y);
  await page.keyboard.down("Space");
  await page.mouse.down();
  await page.mouse.move(middle.x + 80, middle.y + 40, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  await expect(undo).toBeDisabled();
  expect(await host.getAttribute("data-camera")).not.toBe(before);
});

test("Enter on Undo while drawing an outline takes back a point and does not close it", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const points = await openOutline(page);
  const tools = page.getByTestId("outline-tools");
  await tools.getByRole("button", { name: "Draw from scratch" }).click();
  const [first] = points;
  if (first === undefined) throw new Error("no outline points");
  for (const [x, y] of [
    [0, 0],
    [60, 0],
    [60, 60],
    [0, 60],
  ] as const) {
    await page.mouse.click(first.x + x, first.y + y);
  }
  const layer = page.getByTestId("redraw-layer");
  await expect(layer).toHaveAttribute("data-points", "4");
  await tools.getByRole("button", { name: "Undo" }).focus();
  await page.keyboard.press("Enter");
  await expect(layer).toHaveAttribute("data-points", "3");
});

test("a class list that failed once is asked for again", async ({ page }) => {
  test.setTimeout(60_000);
  await failFetch(page, `/projects/${p07}/classes`, "lost");
  await page.goto(`/projects/${p07}/slides/${tumor044}?mode=annotate`);
  await ready(page);
  await page.waitForTimeout(1000);
  await endFault(page);
  await page.keyboard.press("p");
  await expect(page.getByTestId("class-swatch").first()).toBeVisible({ timeout: 12_000 });
});
