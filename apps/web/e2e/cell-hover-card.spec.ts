import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";
import { keepDecisions } from "./keep-decisions.ts";
import { slidePoint } from "./slide-point.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

const cells = { C1: { x: 300, y: 240 }, C2: { x: 520, y: 300 }, C3: { x: 420, y: 520 } };
const emptyTissue = { x: 400, y: 380 };

type Stored = {
  object: string;
  number: number;
  class_name: string;
  score: number;
  outline: number[];
  probabilities: { class_name: string; probability: number }[] | null;
};

const colours: Record<string, string> = {
  Tumor: "#f87171",
  Stroma: "#6ee7b7",
  Immune: "#c084fc",
  Other: "#fbbf24",
};

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const card = (page: Page) => page.locator('[data-slot="cell-hover-card"]');
const tile = (page: Page, cell: string) =>
  page.getByTestId("stage-cells-grid").getByRole("button", { name: new RegExp(`^${cell}\\b`) });

async function contrastFailures(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('[data-slot="cell-hover-card"]')
    .withRules(["color-contrast"])
    .analyze();
  return violations.flatMap((item) => item.nodes.map((node) => node.failureSummary));
}

async function openCells(page: Page) {
  const stored = new Map<string, Stored>();
  page.on("response", async (response) => {
    if (!new URL(response.url()).pathname.endsWith(`/slides/${cellsSlide}/objects`)) return;
    const body = (await response.json().catch(() => null)) as { objects?: Stored[] } | null;
    for (const item of body?.objects ?? []) stored.set(item.object, item);
  });
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  await readyCells(page);
  await expect.poll(() => stored.size).toBeGreaterThan(2);
  return stored;
}

async function readyCells(page: Page) {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("stage-cells-grid").locator("[data-crop]")).toHaveCount(3);
}

async function hover(page: Page, at: { x: number; y: number }) {
  const spot = await slidePoint(page, at);
  await page.mouse.move(spot.x, spot.y);
  return spot;
}

async function expectStored(page: Page, item: Stored | undefined, type = item?.class_name) {
  if (item === undefined || type === undefined) throw new Error("the cell is not stored");
  await expect(card(page)).toHaveCount(1);
  await expect(card(page)).toHaveAttribute("data-cell", item.object);
  const badge = card(page).locator('[data-slot="type-badge"]').first();
  await expect(badge).toHaveText(type);
  await expect(badge).toHaveAttribute("data-colour", colours[type] ?? "");
  const calls = item.probabilities ?? [{ class_name: item.class_name, probability: item.score }];
  const own = calls.find((call) => call.class_name === item.class_name);
  await expect(card(page).locator('[data-slot="certainty"]')).toHaveText(
    `${Math.round((own?.probability ?? item.score) * 100)}% sure`,
  );
  await expect(card(page).locator('[data-slot="hover-call"]')).toHaveText(
    calls
      .filter((call) => call !== own)
      .sort((a, b) => b.probability - a.probability)
      .map((call) => `${call.class_name}${Math.round(call.probability * 100)}%`),
  );
}

test("the card on the slide shows each cell's own stored data, also when moving fast", async ({
  page,
}) => {
  const stored = await openCells(page);
  const one = await slidePoint(page, cells.C1);
  const two = await slidePoint(page, cells.C2);
  await page.mouse.move(one.x, one.y);
  await expect(card(page)).toHaveCount(0);
  await expectStored(page, stored.get("C1"));
  await expect(card(page)).toHaveCSS("pointer-events", "none");
  for (const [spot, cell] of [
    [two, "C2"],
    [one, "C1"],
    [two, "C2"],
  ] as const) {
    await page.mouse.move(spot.x, spot.y);
    await expect(card(page)).toHaveAttribute("data-cell", cell, { timeout: 200 });
    await expectStored(page, stored.get(cell));
  }
  await hover(page, cells.C3);
  await expectStored(page, stored.get("C3"));
  await expect(card(page).locator('[data-slot="hover-call"]')).toHaveCount(0);
  await hover(page, emptyTissue);
  await expect(card(page)).toHaveCount(0);

  await page.reload();
  await readyCells(page);
  await hover(page, cells.C2);
  await expectStored(page, stored.get("C2"));
});

test("the card never covers its cell and stays whole at the edge of the screen", async ({
  page,
}) => {
  await openCells(page);
  for (const cell of ["C1", "C2", "C3"] as const) {
    const spot = await hover(page, cells[cell]);
    await expect(card(page)).toHaveAttribute("data-cell", cell);
    const box = await card(page).boundingBox();
    if (box === null) throw new Error("the card has no box");
    const covers =
      spot.x >= box.x &&
      spot.x <= box.x + box.width &&
      spot.y >= box.y &&
      spot.y <= box.y + box.height;
    expect(covers).toBe(false);
    const apart = Math.max(box.x - spot.x, spot.x - box.x - box.width);
    const middle = Math.abs(box.y + box.height / 2 - spot.y);
    expect(apart).toBeLessThan(45);
    if (cell === "C2") expect(middle).toBeLessThan(12);
  }
  await page.keyboard.press("h");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-tool", "hand");
  const start = await hover(page, emptyTissue);
  const two = await slidePoint(page, cells.C2);
  const area = await page.getByTestId("slide-stage").boundingBox();
  if (area === null) throw new Error("the stage has no box");
  const edge = await page.evaluate(
    ({ y, from }) => {
      let x = from;
      while (document.elementFromPoint(x, y)?.closest('[data-testid="slide-host"]')) x += 4;
      return x;
    },
    { y: two.y, from: two.x },
  );
  await page.mouse.down();
  await page.mouse.move(start.x + edge - 60 - two.x, start.y, { steps: 6 });
  await expect(card(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.mouse.up();
  const near = await hover(page, cells.C2);
  expect(edge - near.x).toBeLessThan(120);
  await expect(card(page)).toHaveAttribute("data-side", "left");
  await expect(card(page)).toHaveAttribute("data-cell", "C2");
  const box = await card(page).boundingBox();
  if (box === null) throw new Error("the card has no box");
  expect(near.x).toBeGreaterThan(box.x + box.width);
  expect(near.x - box.x - box.width).toBeLessThan(45);
  expect(box.x).toBeGreaterThanOrEqual(area.x);
  expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
  expect(box.y).toBeGreaterThanOrEqual(area.y);
  expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height);
});

test("no card while panning, and none after a zoom until the pointer moves", async ({ page }) => {
  await openCells(page);
  await page.keyboard.press("h");
  const spot = await hover(page, cells.C1);
  await expect(card(page)).toHaveAttribute("data-cell", "C1");
  await page.mouse.down();
  await expect(card(page)).toHaveCount(0);
  for (let step = 1; step <= 5; step += 1) {
    await page.mouse.move(spot.x + step * 12, spot.y + step * 6);
    await expect(card(page)).toHaveCount(0);
  }
  await page.mouse.up();
  await hover(page, cells.C1);
  await expect(card(page)).toHaveAttribute("data-cell", "C1");
  await page.mouse.wheel(0, -120);
  await expect(card(page)).toHaveCount(0);
  const appeared = await page.evaluate(async () => {
    const until = performance.now() + 1_000;
    while (performance.now() < until) {
      if (document.querySelector('[data-slot="cell-hover-card"]') !== null) return true;
      await new Promise((next) => requestAnimationFrame(next));
    }
    return false;
  });
  expect(appeared).toBe(false);
  await hover(page, cells.C1);
  await expect(card(page)).toHaveAttribute("data-cell", "C1");
});

test("no card while drawing", async ({ page }) => {
  await openCells(page);
  await page.keyboard.press("l");
  await expect(page.getByTestId("slide-stage")).not.toHaveAttribute("data-tool", /select|hand/);
  await hover(page, cells.C1);
  await page.waitForTimeout(600);
  await expect(card(page)).toHaveCount(0);
});

test("the strip's tiles open the same card by pointer and by keyboard focus", async ({ page }) => {
  const stored = await openCells(page);
  await tile(page, "C1").hover();
  await expectStored(page, stored.get("C1"));
  await tile(page, "C2").hover();
  await expectStored(page, stored.get("C2"));
  await page.mouse.move(5, 5);
  await expect(card(page)).toHaveCount(0);
  await tile(page, "C1").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expectStored(page, stored.get("C1"));
  await expect(tile(page, "C1")).toHaveAccessibleDescription(/C1.*Tumor.*91%/);
  await tile(page, "C3").focus();
  await expectStored(page, stored.get("C3"));
});

test("the strip's card leaves the strip free and stays on the slide", async ({ page }) => {
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(size);
    await openCells(page);
    for (const cell of ["C1", "C3"]) {
      await tile(page, cell).hover();
      await expect(card(page)).toHaveAttribute("data-cell", cell);
      const box = await card(page).boundingBox();
      const strip = await page.getByTestId("stage-cells-grid").boundingBox();
      if (box === null || strip === null) throw new Error("the card or the strip has no box");
      const apart =
        box.x + box.width <= strip.x ||
        box.x >= strip.x + strip.width ||
        box.y + box.height <= strip.y ||
        box.y >= strip.y + strip.height;
      expect(apart).toBe(true);
      expect(box.y).toBeGreaterThanOrEqual(0);
    }
  }
});

test("a changed type shows on the card beside the AI's own, also after a reload", async ({
  page,
}) => {
  await keepDecisions(page);
  const stored = await openCells(page);
  await tile(page, "C1").click();
  await page
    .getByTestId("cell-type-bar")
    .getByRole("button", { name: /Stroma/ })
    .click();
  for (const reload of [false, true]) {
    if (reload) {
      await page.reload();
      await readyCells(page);
    }
    await tile(page, "C2").hover();
    await expectStored(page, stored.get("C2"));
    await expect(card(page).locator('[data-slot="hover-ai-type"]')).toHaveCount(0);
    await tile(page, "C1").hover();
    await expectStored(page, stored.get("C1"), "Stroma");
    const ai = card(page).locator('[data-slot="hover-ai-type"]');
    await expect(ai).toContainText("Tumor");
    await expect(ai.locator('[data-slot="type-badge"]')).toHaveAttribute("data-colour", "#f87171");
  }
});

test("a blind task's card shows the ID and nothing the reviewer may not see", async ({ page }) => {
  await askBlind(page);
  await openCells(page);
  await hover(page, cells.C1);
  await expect(card(page)).toHaveText("C1");
  await hover(page, cells.C2);
  await expect(card(page)).toHaveText("C2");
  await tile(page, "C1").hover();
  await expect(card(page)).toHaveText("C1");
  await expect(
    card(page).locator('[data-slot="type-badge"], [data-slot^="certainty"]'),
  ).toHaveCount(0);
  await expect(card(page)).not.toHaveAttribute("data-type");
});

test("every tile shows the picture of its own cell, and says when it loads or is missing", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    const held: Record<string, (() => void)[]> = {};
    Object.assign(window, { __heldCrops: held });
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      configurable: true,
      get() {
        return source?.get?.call(this) as string;
      },
      set(this: HTMLImageElement, value: string) {
        const number = /cell-crops\/(\d+)$/.exec(value)?.[1];
        if (number === undefined || this.isConnected) source?.set?.call(this, value);
        else {
          held[number] ??= [];
          held[number].push(() => source?.set?.call(this, number === "3" ? "/no-crop" : value));
        }
      },
    });
  });
  const stored = await openCells(page);
  const free = (number: number) =>
    page.evaluate(
      (key) =>
        (window as unknown as { __heldCrops: Record<string, (() => void)[]> }).__heldCrops[
          key
        ]?.forEach((run) => {
          run();
        }),
      String(number),
    );
  const picture = (cell: string) => tile(page, cell).locator('[data-slot="gallery-tile-image"]');
  for (const cell of ["C1", "C2", "C3"]) {
    await expect(tile(page, cell)).toHaveAttribute("data-picture", "loading");
    await expect(picture(cell)).toHaveCSS("background-image", "none");
  }
  for (const cell of ["C1", "C2"]) {
    const number = stored.get(cell)?.number ?? 0;
    await free(number);
    await expect(tile(page, cell)).toHaveAttribute("data-picture", "ready");
    await expect(picture(cell)).toHaveCSS(
      "background-image",
      new RegExp(`/slides/${cellsSlide}/cell-crops/${number}"\\)$`),
    );
  }
  await tile(page, "C1").click();
  const foot = page.getByTestId("object-foot");
  await expect(foot).toHaveAttribute("data-object", "C1");
  await expect(foot.getByTestId("object-foot-crop")).toHaveAttribute("src", /cell-crops\/1$/);
  await tile(page, "C3").click();
  await expect(foot).toHaveAttribute("data-object", "C3");
  await expect(foot.getByTestId("object-foot-crop-loading")).toBeVisible();
  await expect(foot.getByTestId("object-foot-crop")).toHaveCount(0);
  await tile(page, "C2").click();
  await expect(foot.getByTestId("object-foot-crop")).toHaveAttribute("src", /cell-crops\/2$/);
  await free(3);
  await expect(tile(page, "C3")).toHaveAttribute("data-picture", "missing");
  await expect(picture("C3")).toHaveCSS("background-image", "none");
  await expect(tile(page, "C3").getByTestId("tile-outline")).toBeVisible();
});

for (const theme of ["dark", "light"] as const) {
  test(`the card shows the stored data and reads well in ${theme}`, async ({ page }) => {
    await page.addInitScript((choice) => {
      window.localStorage.setItem("parfocal.device-settings", JSON.stringify({ theme: choice }));
    }, theme);
    const stored = await openCells(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const cell of ["C1", "C2"] as const) {
      await hover(page, cells[cell]);
      await expectStored(page, stored.get(cell));
      const failures = await contrastFailures(page);
      expect(failures).toEqual([]);
    }
  });
}

test("outside a task the card agrees with the cell a click picks", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/00000000-0000-4000-8005-000000000001?as=DH`);
  const set = page.locator(
    '[data-testid="result-set-cells"][data-set="00000000-0000-4000-8006-000000000002"]',
  );
  await expect(set).toHaveAttribute("data-drawn", "outlines", { timeout: 40_000 });
  await slidePoint(page, emptyTissue);
  const box = await page.getByTestId("slide-host").boundingBox();
  if (box === null) throw new Error("the slide has no box");
  const found: { x: number; y: number; id: string; type: string }[] = [];
  let last = "";
  for (let y = 120; y < box.height - 120 && found.length < 2; y += 14) {
    for (let x = 120; x < box.width - 360 && found.length < 2; x += 14) {
      const at = { x: box.x + x, y: box.y + y };
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(60);
      const id = (await set.getAttribute("data-picked")) ?? "";
      if (id === "" || id === last) continue;
      last = id;
      await expect(page.getByTestId("picked-cell-id")).toHaveText(id);
      const type = (await page.getByTestId("picked-cell-type").textContent()) ?? "";
      found.push({ ...at, id, type });
    }
  }
  expect(found).toHaveLength(2);
  for (const { x, y, id, type } of [...found, ...found]) {
    await page.mouse.move(x, y);
    await expect(card(page)).toHaveAttribute("data-cell", `C${id.split(":").at(-1)}`);
    await expect(card(page)).toHaveAttribute("data-type", type);
  }
});

test("hovering a slide with many cells keeps every frame inside the budget", {
  tag: "@budget",
}, async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { __parfocalFake: { cellSample: 200 } }));
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect
    .poll(() => page.getByTestId("stage-cells-grid").locator("[data-crop]").count())
    .toBeGreaterThan(100);
  await slidePoint(page, emptyTissue);
  const box = await page.getByTestId("slide-host").boundingBox();
  if (box === null) throw new Error("the slide has no box");
  await page.evaluate(() => {
    const long: number[] = [];
    Object.assign(window, { __longTasks: long });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) long.push(entry.duration);
    }).observe({ type: "longtask" });
  });
  for (let step = 0; step < 80; step += 1) {
    await page.mouse.move(
      box.x + 80 + ((step * 37) % (box.width - 420)),
      box.y + 120 + ((step * 23) % (box.height - 360)),
    );
  }
  const long = await page.evaluate(
    () => (window as unknown as { __longTasks: number[] }).__longTasks,
  );
  expect(long).toEqual([]);
});
