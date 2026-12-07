import { round5Tasks } from "../src/study/study-model.ts";
import { expect, type Page, test } from "./a11y.ts";
import { presetRun } from "./study-round5-walk.ts";

test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 30_000 });

const checkIndex = round5Tasks.findIndex((task) => task.id === "check-cells");

type Seen = { object: string; kind: string; outline?: number[] | null };

const centreOf = (outline: number[]) => {
  const xs = outline.filter((_, index) => index % 2 === 0);
  const ys = outline.filter((_, index) => index % 2 === 1);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
};

async function settledCamera(page: Page) {
  let last = "";
  let steady = 0;
  await expect
    .poll(
      async () => {
        const now = (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "";
        steady = now === last ? steady + 1 : 0;
        last = now;
        return steady >= 4;
      },
      { intervals: [150] },
    )
    .toBe(true);
  const [x = 0, y = 0, zoom = 0] = last.split(",").map(Number);
  return { x, y, zoom };
}

async function clickSlidePoint(page: Page, at: { x: number; y: number }) {
  const camera = await settledCamera(page);
  const box = await page.getByTestId("slide-stage").boundingBox();
  if (box === null) throw new Error("the slide stage has no box");
  const scale = 2 ** camera.zoom;
  const screen = {
    x: box.x + (at.x - camera.x) * scale + box.width / 2,
    y: box.y + (at.y - camera.y) * scale + box.height / 2,
  };
  const inside =
    screen.x > box.x + 40 &&
    screen.x < box.x + box.width - 40 &&
    screen.y > box.y + 40 &&
    screen.y < box.y + box.height - 40;
  if (!inside) return false;
  const bare = await page.evaluate(({ x, y }) => {
    const target = document.elementFromPoint(x, y);
    return (
      target !== null &&
      target.closest('[data-testid="slide-stage"]') !== null &&
      target.closest(
        "button, a, input, [role=dialog], [role=toolbar], [data-testid=cell-type-bar], [data-testid=study-goal]",
      ) === null
    );
  }, screen);
  if (!bare) return false;
  await page.mouse.click(screen.x, screen.y);
  return true;
}

test("clicking four cells on the slide answers them and completes check-cells", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const seen = new Map<string, Seen>();
  const decided = new Set<string>();
  page.on("response", async (response) => {
    if (!/\/api\/review-tasks\/[^/]+\/slides\/[^/]+\/decisions(\?|$)/.test(response.url())) return;
    const body = (await response.json().catch(() => null)) as unknown;
    const list = Array.isArray(body)
      ? body
      : ((body as { decisions?: unknown[] } | null)?.decisions ?? []);
    for (const item of list as { object?: string }[]) if (item.object) decided.add(item.object);
  });
  page.on("response", async (response) => {
    if (!/\/api\/review-tasks\/[^/]+\/slides\/[^/]+\/objects(\?|$)/.test(response.url())) return;
    const body = (await response.json().catch(() => null)) as { objects?: Seen[] } | null;
    for (const item of body?.objects ?? []) seen.set(item.object, item);
  });
  await presetRun(page, "P-FAKE");
  await page.goto("/study");
  await page.getByRole("button", { name: "I agree and start" }).click();
  await page.evaluate((index) => {
    const key = "parfocal.study.run";
    const run = JSON.parse(window.sessionStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    window.sessionStorage.setItem(key, JSON.stringify({ ...run, index }));
  }, checkIndex);
  await page.reload();
  await page.getByRole("button", { name: "Start task", exact: true }).click({ timeout: 15_000 });
  const stage = page.getByTestId("slide-stage").first();
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 45_000 });
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-decisions-ready", "true", { timeout: 30_000 });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Objects" }).click();
  await page
    .locator('[data-slot="findings-zones"] li')
    .filter({ hasNotText: / 0 open$/ })
    .first()
    .getByRole("button")
    .click();
  await expect(page.getByTestId("cell-type-bar")).toBeVisible();
  const camera = await settledCamera(page);
  const view = await stage.boundingBox();
  if (view === null) throw new Error("the slide stage has no box");
  await page.mouse.move(
    view.x + (264 - camera.x) * 2 ** camera.zoom + view.width / 2,
    view.y + (220 - camera.y) * 2 ** camera.zoom + view.height / 2,
  );
  for (let step = 0; step < 40 && (await settledCamera(page)).zoom < 2.5; step += 1) {
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(60);
  }
  expect((await settledCamera(page)).zoom).toBeGreaterThan(2);

  const answeredCount = async () => Number(await panel.getAttribute("data-answered-cells"));
  const first = await answeredCount();
  const clickedCells = new Set<string>();
  const zoneRow = page
    .locator('[data-slot="findings-zones"] li')
    .filter({ hasNotText: / 0 open$/ })
    .first()
    .getByRole("button");
  for (let round = 0; round < 12 && (await answeredCount()) < first + 4; round += 1) {
    const open = [...seen.values()].filter(
      (item) =>
        item.kind === "cell" &&
        item.outline &&
        !decided.has(item.object) &&
        !clickedCells.has(item.object),
    );
    let picked = false;
    for (const cell of open) {
      if (!(await clickSlidePoint(page, centreOf(cell.outline ?? [])))) continue;
      await expect(panel).toHaveAttribute("data-current", cell.object);
      clickedCells.add(cell.object);
      await expect(page.getByTestId("cell-type-bar")).toHaveAttribute(
        "aria-label",
        `Type for ${cell.object}`,
      );
      await page.getByTestId("cell-type-bar").getByRole("button", { name: /Agree/ }).click();
      picked = true;
      break;
    }
    if (!picked) await zoneRow.click();
    await page.waitForTimeout(300);
  }
  expect(await answeredCount()).toBeGreaterThanOrEqual(first + 4);
  expect(clickedCells.size).toBeGreaterThanOrEqual(4);
  await expect(page.getByTestId("study-task-done")).toBeVisible({ timeout: 15_000 });
});
