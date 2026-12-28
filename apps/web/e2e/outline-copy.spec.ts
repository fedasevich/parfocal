import { expect, type Locator, type Page, test } from "./a11y.ts";
import { keepDecisions } from "./keep-decisions.ts";
import { slidePoint } from "./slide-point.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

type Spot = { x: number; y: number };
type Pair = [number, number];

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 150_000 });

const editor = (page: Page) => page.getByTestId("outline-editor");
const tools = (page: Page) => page.getByTestId("outline-tools");
const button = (page: Page, name: string) => tools(page).getByRole("button", { name });
const modZ = "ControlOrMeta+z";
const redoKeys = "Shift+ControlOrMeta+z";

async function openGuided(page: Page, object = "T5") {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=${object}`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await expect(panel).toHaveAttribute("data-current", object);
  return panel;
}

async function cameraRests(page: Page) {
  let last: string | null = null;
  await expect
    .poll(
      async () => {
        const before = last;
        last = await page.getByTestId("slide-host").getAttribute("data-camera");
        return last !== null && last === before;
      },
      { intervals: [250] },
    )
    .toBe(true);
}

async function boundaryIsOff(page: Page, panel: Locator) {
  const object = (await panel.getAttribute("data-current")) ?? "";
  const answers = page.getByRole("group", { name: `Your answer on ${object}` });
  const change = panel
    .getByTestId("decision-row")
    .getByRole("button", { name: "Change", exact: true });
  await expect(answers.or(change).first()).toBeVisible();
  if (await change.isVisible()) await change.click();
  await answers
    .getByRole("button", { name: /Disagree/ })
    .first()
    .click();
  await panel.getByRole("button", { name: "Boundary is off" }).click();
  await expect(editor(page)).toHaveAttribute("data-editing", object);
  await cameraRests(page);
  return object;
}

const storedRing = (page: Page, object: string) =>
  page.evaluate(
    async ([task, slide, id]) => {
      const base = `/api/review-tasks/${task}/slides/${slide}`;
      const layer = (await (await fetch(`${base}/layer`)).json()) as {
        edits: { object: string; geometry: { coordinates: [number, number][][] } | null }[];
      };
      const edited = layer.edits.find((item) => item.object === id)?.geometry?.coordinates[0];
      if (edited) return edited.slice(0, -1);
      const listed = (await (await fetch(`${base}/objects`)).json()) as {
        objects: { object: string; outline: number[] }[];
      };
      const flat = listed.objects.find((item) => item.object === id)?.outline ?? [];
      return Array.from({ length: flat.length / 2 }, (_, index): [number, number] => [
        flat[index * 2] ?? 0,
        flat[index * 2 + 1] ?? 0,
      ]);
    },
    [rt14, a1, object] as const,
  );

async function handles(page: Page): Promise<Spot[]> {
  const spots: Spot[] = [];
  for (const handle of await page.getByTestId("outline-point").all()) {
    const box = await handle.boundingBox();
    if (box !== null) spots.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  return spots;
}

async function expectShows(page: Page, ring: Pair[]) {
  await expect(editor(page)).toHaveAttribute("data-points", String(ring.length));
  const wanted: Spot[] = [];
  for (const [x, y] of ring) wanted.push(await slidePoint(page, { x, y }));
  const shown = await handles(page);
  wanted.forEach((spot, index) => {
    expect(Math.abs(spot.x - (shown[index]?.x ?? -1))).toBeLessThan(1.5);
    expect(Math.abs(spot.y - (shown[index]?.y ?? -1))).toBeLessThan(1.5);
  });
}

async function drag(page: Page, from: Spot, to: Spot) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

function countEdits(page: Page) {
  const seen: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/edits/"))
      seen.push(request.method());
  });
  return seen;
}

const draft = (page: Page) => page.getByTestId("outline-draft").getAttribute("points");

const at = (spots: Spot[], index: number) => spots[index] ?? { x: 0, y: 0 };

test("Boundary is off opens a copy of that object's outline, and Cancel or Done without a change stores nothing", async ({
  page,
}) => {
  const edits = countEdits(page);
  for (const [wanted, leave] of [
    ["T5", "Cancel"],
    ["T4", "Done"],
  ] as const) {
    const panel = await openGuided(page, wanted);
    const object = await boundaryIsOff(page, panel);
    const ring = await storedRing(page, object);
    await expectShows(page, ring);
    await expect(page.getByTestId("outline-original")).toBeVisible();
    await expect(button(page, "Undo")).toBeDisabled();
    await expect(button(page, "Reset to the AI outline")).toBeDisabled();
    if (leave === "Cancel") {
      const spots = await handles(page);
      const first = at(spots, 0);
      await drag(page, first, { x: first.x - 20, y: first.y - 20 });
      await expect(button(page, "Undo")).toBeEnabled();
    }
    await button(page, leave).click();
    await expect(editor(page)).toHaveCount(0);
  }
  expect(edits).toEqual([]);
  await expect(page.getByTestId("review-object-outlines")).toHaveAttribute("data-reviewed", "");
});

test("a point is moved, added and removed with undo and redo, and the saved outline is there after a reload", async ({
  page,
}) => {
  const panel = await openGuided(page);
  const object = await boundaryIsOff(page, panel);
  const ring = await storedRing(page, object);
  await expectShows(page, ring);
  const spots = await handles(page);
  const [p0, p1, p2] = [at(spots, 0), at(spots, 1), at(spots, 2)];
  const start = await draft(page);

  await drag(page, p0, { x: p0.x - 18, y: p0.y - 14 });
  const moved = await draft(page);
  expect(moved).not.toBe(start);
  await button(page, "Undo").click();
  await expect.poll(() => draft(page)).toBe(start);
  await button(page, "Redo").click();
  await expect.poll(() => draft(page)).toBe(moved);

  const middle = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  await drag(page, middle, { x: middle.x + 24, y: middle.y + 4 });
  await expect(editor(page)).toHaveAttribute("data-points", "5");
  await page.keyboard.press(modZ);
  await expect(editor(page)).toHaveAttribute("data-points", "4");
  await page.keyboard.press(redoKeys);
  await expect(editor(page)).toHaveAttribute("data-points", "5");

  const last = at(await handles(page), 4);
  await page.keyboard.down("Alt");
  await page.mouse.click(last.x, last.y);
  await page.keyboard.up("Alt");
  await expect(editor(page)).toHaveAttribute("data-points", "4");
  await button(page, "Undo").click();
  await expect(editor(page)).toHaveAttribute("data-points", "5");
  await page.keyboard.press(redoKeys);
  await expect(editor(page)).toHaveAttribute("data-points", "4");

  const saved = page.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().includes("/edits/"),
  );
  await button(page, "Done").click();
  expect((await saved).status()).toBe(200);
  await expect(editor(page)).toHaveCount(0);
  const kept = await storedRing(page, object);
  expect(kept).toHaveLength(4);
  expect(kept).not.toEqual(ring);

  await page.goto(
    `/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=${encodeURIComponent(object)}`,
  );
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await expect(panel).toHaveAttribute("data-current", object);
  await expect(page.getByTestId("review-object-outlines")).toHaveAttribute("data-reviewed", object);
  expect(await storedRing(page, object)).toEqual(kept);
  const start2 = page.getByRole("button", { name: "Got it, start" });
  if (await start2.isVisible()) await start2.click();
  await panel.getByRole("button", { name: "Edit shape" }).first().click();
  await expectShows(page, kept);

  const cleared = page.waitForRequest(
    (request) => request.method() === "DELETE" && request.url().includes("/edits/"),
  );
  await button(page, "Reset to the AI outline").click();
  await expectShows(page, ring);
  await button(page, "Done").click();
  await cleared;
  await expect(page.getByTestId("review-object-outlines")).toHaveAttribute("data-reviewed", "");
});

test("drawing from scratch has undo and redo, and lands in the same editor before it is saved", async ({
  page,
}) => {
  const edits = countEdits(page);
  const panel = await openGuided(page);
  const object = await boundaryIsOff(page, panel);
  await expectShows(page, await storedRing(page, object));
  const spots = await handles(page);
  await button(page, "Draw from scratch").click();
  const layer = page.getByTestId("redraw-layer");
  await expect(layer).toHaveAttribute("data-points", "0");
  for (const spot of spots.slice(0, 3)) await page.mouse.click(spot.x + 6, spot.y + 6);
  await expect(layer).toHaveAttribute("data-points", "3");
  await page.keyboard.press(modZ);
  await expect(layer).toHaveAttribute("data-points", "2");
  await page.keyboard.press(redoKeys);
  await expect(layer).toHaveAttribute("data-points", "3");
  await button(page, "Undo").click();
  await expect(layer).toHaveAttribute("data-points", "2");
  await button(page, "Redo").click();
  await expect(layer).toHaveAttribute("data-points", "3");

  await page.keyboard.press("j");
  await expect(page.getByTestId("outline-leave")).toContainText("is not closed");
  await expect(panel).toHaveAttribute("data-current", object);
  await panel.getByRole("button", { name: "Go on drawing" }).click();
  await expect(layer).toHaveAttribute("data-points", "3");

  await page.keyboard.press("Enter");
  await expect(editor(page)).toHaveAttribute("data-points", "3");
  expect(edits).toEqual([]);
  const corner = at(await handles(page), 0);
  await drag(page, corner, { x: corner.x - 16, y: corner.y - 10 });
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().includes("/edits/"),
  );
  await page.keyboard.press("Enter");
  await saved;
  await expect(editor(page)).toHaveCount(0);
  expect(edits).toEqual(["PUT"]);
  expect(await storedRing(page, object)).toHaveLength(3);
});

test("Esc leaves the drawing for the copy, then the copy, with nothing stored", async ({
  page,
}) => {
  const edits = countEdits(page);
  const panel = await openGuided(page);
  const object = await boundaryIsOff(page, panel);
  const ring = await storedRing(page, object);
  await expectShows(page, ring);
  const first = at(await handles(page), 0);
  await button(page, "Draw from scratch").click();
  await page.mouse.click(first.x, first.y);
  await page.keyboard.press("Escape");
  await expectShows(page, ring);
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  expect(edits).toEqual([]);
});

test("a saved Boundary is off reason still offers the outline after a reload, and Cancel keeps it", async ({
  page,
}) => {
  await keepDecisions(page);
  for (const wanted of ["T5", "T4"]) {
    const panel = await openGuided(page, wanted);
    await boundaryIsOff(page, panel);
    await expect(page.getByTestId("outline-cancel-note")).toContainText("Your decision stays");
    await button(page, "Cancel").click();
    await expect(editor(page)).toHaveCount(0);
    const chip = panel.getByRole("button", { name: "Boundary is off" });
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await panel.getByRole("button", { name: "Adjust the outline" }).click();
    await expect(editor(page)).toHaveAttribute("data-editing", wanted);
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await button(page, "Cancel").click();

    await page.reload();
    await openGuided(page, wanted);
    await expect(panel.getByTestId("stage-review-object")).toHaveAttribute(
      "data-decision",
      "disagree",
    );
    await panel.getByRole("button", { name: "Adjust the outline" }).click();
    await expect(editor(page)).toHaveAttribute("data-editing", wanted);
    await button(page, "Cancel").click();
    await expect(editor(page)).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Adjust the outline" })).toBeVisible();
  }
});

test("a long outline opens with all its points and few handles, and that alone is not a change", async ({
  page,
}) => {
  const panel = await openGuided(page);
  const object = (await panel.getAttribute("data-current")) ?? "";
  const ring = await storedRing(page, object);
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const long = Array.from({ length: 90 }, (_, index) => {
    const angle = (index / 90) * Math.PI * 2;
    return [
      (mid[0] ?? 0) + (Math.cos(angle) * (Math.max(...xs) - Math.min(...xs))) / 2,
      (mid[1] ?? 0) + (Math.sin(angle) * (Math.max(...ys) - Math.min(...ys))) / 2,
    ];
  });
  await page.evaluate(
    async ({ url, coordinates }) => {
      await fetch(url, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          class_id: null,
          deleted: false,
          geometry: { type: "Polygon", coordinates: [[...coordinates, coordinates[0]]] },
        }),
      });
    },
    { url: `/api/review-tasks/${rt14}/slides/${a1}/edits/${object}`, coordinates: long },
  );
  await openGuided(page);
  const edits = countEdits(page);
  await expect(panel).toHaveAttribute("data-current", object);
  await boundaryIsOff(page, panel);
  await expect(editor(page)).toHaveAttribute("data-points", "90");
  await expect(page.getByTestId("outline-point")).toHaveCount(32);
  await button(page, "Done").click();
  await expect(editor(page)).toHaveCount(0);
  expect(edits).toEqual([]);
  expect(await storedRing(page, object)).toHaveLength(90);
});

test.describe("with a finger", () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

  test("a tapped point is removed with a button, down to the last three", async ({ page }) => {
    const panel = await openGuided(page);
    await page.getByRole("button", { name: "Resize the panel" }).tap();
    await boundaryIsOff(page, panel);
    await expect(editor(page)).toHaveAttribute("data-points", "4");
    const remove = button(page, "Remove point");
    await expect(remove).toBeDisabled();
    const first = at(await handles(page), 0);
    await page.touchscreen.tap(first.x - 12, first.y - 12);
    await expect(page.getByTestId("outline-point").first()).toHaveAttribute(
      "data-selected",
      "true",
    );
    await remove.tap();
    await expect(editor(page)).toHaveAttribute("data-points", "3");
    await expect(remove).toBeDisabled();
    const left = at(await handles(page), 0);
    await page.touchscreen.tap(left.x, left.y);
    await expect(page.getByTestId("outline-point").first()).toHaveAttribute(
      "data-selected",
      "true",
    );
    await expect(remove).toBeDisabled();
    await button(page, "Undo").tap();
    await expect(editor(page)).toHaveAttribute("data-points", "4");
  });
});

const settling = [
  { who: "the owner in the queue", path: "disagreements?stage=open", route: "disagreement-queue" },
  { who: "the adjudicator", path: "adjudicate?stage=sent", route: "adjudication" },
] as const;

for (const { who, path, route } of settling) {
  test(`${who} adjusts a copy, draws from scratch and cancels with the same tools`, async ({
    page,
  }) => {
    const sent: string[] = [];
    let settledRing: Pair[] = [];
    page.on("response", async (response) => {
      if (route !== "adjudication" || response.request().method() !== "GET") return;
      const body = (await response.json().catch(() => null)) as {
        objects?: { object: string; outlines?: { reviewer: string; outline: number[] }[] }[];
      } | null;
      if (!Array.isArray(body?.objects)) return;
      const flat = body.objects
        .find((item) => item.object === "T5")
        ?.outlines?.find((item) => item.reviewer === "A")?.outline;
      if (flat === undefined) return;
      settledRing = Array.from(
        { length: flat.length / 2 },
        (_, index): Pair => [flat[index * 2] ?? 0, flat[index * 2 + 1] ?? 0],
      );
    });
    page.on("request", (request) => {
      if (request.method() !== "GET" && request.url().endsWith("/outline")) {
        sent.push(request.method());
      }
    });
    await page.goto(`/tasks/${rt14}/${path}`);
    if (route === "adjudication") {
      await expect(page.getByText("Do you agree that T4 is tumor?")).toBeVisible();
      await page.keyboard.press("x");
    } else await page.getByRole("button", { name: /^T5 / }).click();
    const stage = page.getByTestId("object-stage");
    await expect(stage).toHaveAttribute("data-object", "T5");
    await expect(stage.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
      timeout: 30_000,
    });
    const settle = page.getByTestId("outline-settle");
    const frame = stage.getByTestId("object-frame");
    if (route === "adjudication") {
      const picked = page.waitForRequest((request) => request.url().endsWith("/T5/outline"));
      await settle.getByRole("button", { name: "Use this outline" }).first().click();
      await picked;
      await expect(frame).toHaveAttribute("data-outlines", "3");
      sent.length = 0;
    } else await expect(frame).toHaveAttribute("data-object", "T5");
    const adjust = settle.getByRole("button", { name: "Adjust the outline" });

    await adjust.click();
    await expect(editor(page)).toHaveAttribute("data-editing", "T5");
    const ring = route === "adjudication" ? settledRing : await storedRing(page, "T5");
    await expectShows(page, ring);
    await stage.scrollIntoViewIfNeeded();
    const spots = await handles(page);
    const [p0, p1, p2] = [at(spots, 0), at(spots, 1), at(spots, 2)];
    const start = await draft(page);
    await drag(page, p0, { x: p0.x + 12, y: p0.y + 9 });
    const moved = await draft(page);
    expect(moved).not.toBe(start);
    await button(page, "Undo").click();
    await expect.poll(() => draft(page)).toBe(start);
    await page.keyboard.press(redoKeys);
    await expect.poll(() => draft(page)).toBe(moved);
    await button(page, "Cancel").click();
    await expect(editor(page)).toHaveCount(0);
    await adjust.click();
    await button(page, "Done").click();
    await expect(editor(page)).toHaveCount(0);
    expect(sent).toEqual([]);
    await expect(settle).toHaveAttribute(
      "data-settled",
      route === "adjudication" ? "picked" : "none",
    );

    await adjust.click();
    await expectShows(page, ring);
    const middle = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    await drag(page, middle, { x: middle.x - 14, y: middle.y + 5 });
    await expect(editor(page)).toHaveAttribute("data-points", "5");
    await page.keyboard.press("Backspace");
    await expect(editor(page)).toHaveAttribute("data-points", "4");
    await button(page, "Undo").click();
    await expect(editor(page)).toHaveAttribute("data-points", "5");
    const saved = page.waitForRequest(
      (request) => request.method() === "PUT" && request.url().endsWith("/T5/outline"),
    );
    await button(page, "Done").click();
    const body = (await saved).postDataJSON() as { geometry: { coordinates: Pair[][] } };
    const kept = (body.geometry.coordinates[0] ?? []).slice(0, -1);
    expect(kept).toHaveLength(5);
    await expect(settle).toHaveAttribute("data-settled", "drawn");
    await adjust.click();
    await expectShows(page, kept);

    await button(page, "Draw from scratch").click();
    const layer = page.getByTestId("redraw-layer");
    await stage.scrollIntoViewIfNeeded();
    for (const [x, y] of ring.slice(0, 3)) {
      const spot = await slidePoint(page, { x, y });
      await page.mouse.click(spot.x, spot.y);
    }
    await expect(layer).toHaveAttribute("data-points", "3");
    await button(page, "Undo").click();
    await expect(layer).toHaveAttribute("data-points", "2");
    await page.keyboard.press(redoKeys);
    await expect(layer).toHaveAttribute("data-points", "3");
    await button(page, "Finish outline").click();
    await expect(editor(page)).toHaveAttribute("data-points", "3");
    await button(page, "Cancel").click();
    await expect(editor(page)).toHaveCount(0);
    expect(sent).toEqual(["PUT"]);
  });
}

for (const size of [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
]) {
  test(`the outline tools are whole and on top at ${size.width}x${size.height}, with one main button`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const panel = await openGuided(page);
    await boundaryIsOff(page, panel);
    await expect(page.getByTestId("outline-edge-dot")).toHaveCount(4);
    const covered = () =>
      tools(page)
        .getByRole("button")
        .evaluateAll((all) =>
          all.flatMap((item) => {
            const box = item.getBoundingClientRect();
            const corners = [
              [box.left + 3, box.top + 3],
              [box.right - 3, box.bottom - 3],
            ] as const;
            const seen = corners.every(([x, y]) => {
              const top = document.elementFromPoint(x, y);
              return top !== null && item.contains(top);
            });
            return seen ? [] : [item.textContent];
          }),
        );
    const main = panel.locator('[data-slot="button"][data-variant="primary"]');
    await expect.poll(covered).toEqual([]);
    await expect(main).toHaveText(["Done"]);
    await expect(
      page
        .getByTestId("inspector-objects-foot")
        .getByRole("button", { name: /Previous|Next|Skip for now/ }),
    ).toHaveCount(0);
    await button(page, "Draw from scratch").click();
    await expect.poll(covered).toEqual([]);
    await expect(main).toHaveText(["Finish outline"]);
    await button(page, "Cancel drawing").click();
    await button(page, "Cancel").click();
    await expect(
      page.getByTestId("inspector-objects-foot").getByRole("button", { name: /Next|Skip for now/ }),
    ).toBeVisible();
  });
}
