import assert from "node:assert/strict";
import { test } from "node:test";
import {
  belowCutoffAlpha,
  belowCutoffDash,
  clampOpacity,
  classColors,
  confidenceTint,
  confidenceTints,
  type DrawnObject,
  type DrawSettings,
  decisionColours,
  defaultDrawSettings,
  drawObjectOverlays,
  scoreColour,
} from "../../src/index.ts";
import { currentRingFloor, filledAlpha, shownAlphaOf } from "../../src/overlay/draw-style.ts";

const square = (x: number, y: number, size = 10) => [
  x,
  y,
  x + size,
  y,
  x + size,
  y + size,
  x,
  y + size,
];

const objects: DrawnObject[] = [
  { id: "T1", kind: "region", ring: square(0, 0, 40), className: "tumor", score: 0.9 },
  {
    id: "C1",
    kind: "cell",
    ring: square(50, 0),
    className: "immune",
    score: 0.8,
    decision: "agree",
  },
  {
    id: "C2",
    kind: "cell",
    ring: square(70, 0),
    className: "stroma",
    score: 0.3,
    decision: "unsure",
  },
  { id: "C3", kind: "cell", ring: square(90, 0), className: "other", score: 0.1 },
];

function draw(change: Partial<DrawSettings> = {}, current?: { id: string; tint: null }) {
  return drawObjectOverlays({
    id: "objects",
    objects,
    settings: { ...defaultDrawSettings, ...change },
    ...(current ? { current } : {}),
  });
}

function overlay(result: ReturnType<typeof draw>, part: string) {
  const found = result.overlays.find((item) => item.id === `objects:${part}`);
  assert.ok(found, `no ${part} overlay`);
  return found;
}

function alphas(colors: Uint8Array): number[] {
  return Array.from({ length: colors.length / 4 }, (_, item) => colors[item * 4 + 3] ?? 0);
}

test("outline draws no fill and fill draws a translucent one at the chosen width", () => {
  assert.equal(overlay(draw(), "main").style.fillOpacity, 0);
  assert.ok(overlay(draw({ draw: "fill" }), "main").style.fillOpacity > 0.3);
  for (const widthPx of [1, 2, 3] as const) {
    assert.equal(overlay(draw({ widthPx }), "main").style.lineWidthPx, widthPx);
  }
});

test("dots draw cells as points at their centre and keep regions as outlines", () => {
  const main = overlay(draw({ draw: "dots", cutoff: 0 }), "main");
  assert.equal(main.shapes.points?.count, 3);
  assert.equal(main.shapes.polygons?.count, 1);
  assert.deepEqual(Array.from(main.shapes.points?.positions ?? []).slice(0, 2), [55, 5]);
  assert.equal(overlay(draw(), "main").shapes.points, undefined);
});

test("a cell that is only a point draws as a dot in every mode, with a halo when it is current", () => {
  const point = {
    id: "C9",
    kind: "cell" as const,
    ring: [420, 80],
    className: "tumor" as const,
    score: 1,
  };
  for (const mode of ["outline", "fill", "dots"] as const) {
    const drawn = drawObjectOverlays({
      id: "points",
      objects: [point],
      settings: { ...defaultDrawSettings, draw: mode, cutoff: 0 },
      current: { id: "C9", tint: null },
    });
    const main = drawn.overlays.find((item) => item.id === "points:main");
    const halo = drawn.overlays.find((item) => item.id === "points:current");
    assert.deepEqual([...(main?.shapes.points?.positions ?? [])], [420, 80]);
    assert.equal(main?.shapes.polygons, undefined);
    assert.deepEqual([...(halo?.shapes.points?.positions ?? [])], [420, 80]);
    assert.ok((halo?.style.pointRadiusPx ?? 0) > (main?.style.pointRadiusPx ?? 0));
    assert.ok((halo?.order ?? 0) < (main?.order ?? 0));
  }
});

test("opacity is clamped between 0 and 100 and sets the overlay opacity", () => {
  assert.equal(clampOpacity(-5), 0);
  assert.equal(clampOpacity(250), 100);
  assert.ok(Math.abs(shownAlphaOf(overlay(draw({ opacity: 40 }), "main").opacity) - 0.4) < 1e-9);
  assert.equal(overlay(draw({ opacity: 0 }), "main").opacity, 0);
  assert.equal(overlay(draw(), "main").opacity, 1);
});

test("the opacity the layer is given draws as exactly the share the person chose", () => {
  for (const share of [10, 25, 55, 100]) {
    const drawn = draw({ opacity: share, cutoff: 0 });
    const main = overlay(drawn, "main");
    assert.ok(Math.abs(shownAlphaOf(main.opacity) - share / 100) < 1e-9);
    assert.ok(
      Math.abs((drawn.shown.find((entry) => entry.part === "main")?.outline ?? 0) - share / 100) <
        1e-9,
    );
  }
});

test("the current ring fades with the opacity but never below its floor", () => {
  const picked = { id: "C1", tint: null };
  const at = (opacity: number) =>
    drawObjectOverlays({
      id: "o",
      objects,
      settings: { ...defaultDrawSettings, opacity, cutoff: 0 },
      current: picked,
    });
  const ringAlpha = (opacity: number) => {
    const ring = at(opacity).overlays.find((entry) => entry.id === "o:current");
    return shownAlphaOf(ring?.opacity ?? -1);
  };
  assert.ok(Math.abs(ringAlpha(100) - 1) < 1e-9);
  assert.ok(Math.abs(ringAlpha(0) - currentRingFloor) < 1e-9);
  assert.ok(ringAlpha(10) > ringAlpha(0));
  assert.ok(ringAlpha(10) < 0.6);
  assert.equal(at(10).shown.find((entry) => entry.part === "current")?.fill, 0);
});

test("fills and dots report the chosen share as their own alpha", () => {
  const filled = draw({ draw: "fill", opacity: 10, cutoff: 0 });
  assert.ok(Math.abs((filled.shown[0]?.fill ?? 0) - 0.1 * shownAlphaOf(filledAlpha)) < 1e-9);
  const dotted = draw({ draw: "dots", opacity: 10, cutoff: 0 });
  assert.ok(Math.abs((dotted.shown[0]?.dot ?? 0) - 0.1) < 1e-9);
  assert.equal(draw({ draw: "outline", cutoff: 0 }).shown[0]?.dot, null);
});

test("colour by class, score and decision pick different colours", () => {
  const colourOf = (change: Partial<DrawSettings>, index: number) => {
    const batch = overlay(draw({ cutoff: 0, ...change }), "main").shapes.polygons;
    return Array.from(batch?.colors.subarray(index * 4, index * 4 + 3) ?? []);
  };
  assert.deepEqual(colourOf({ colourBy: "class" }, 0), [...classColors.tumor.slice(0, 3)]);
  assert.deepEqual(colourOf({ colourBy: "score" }, 0), [...scoreColour(0.9).slice(0, 3)]);
  assert.deepEqual(colourOf({ colourBy: "decision" }, 1), [...decisionColours.agree.slice(0, 3)]);
  assert.deepEqual(colourOf({ colourBy: "decision" }, 3), [...decisionColours.open.slice(0, 3)]);
  assert.notDeepEqual(scoreColour(0.1), scoreColour(0.9));
});

test("objects under the score cutoff draw dashed at half opacity", () => {
  const result = draw({ cutoff: 0.5 });
  assert.deepEqual(result.belowCutoff, ["C2", "C3"]);
  const below = overlay(result, "below");
  assert.deepEqual(below.style.dash, belowCutoffDash);
  assert.deepEqual(alphas(below.shapes.polygons?.colors ?? new Uint8Array()), [
    Math.round(255 * belowCutoffAlpha),
    Math.round(255 * belowCutoffAlpha),
  ]);
  const main = overlay(result, "main");
  assert.equal(main.style.dash, null);
  assert.deepEqual(alphas(main.shapes.polygons?.colors ?? new Uint8Array()), [255, 255]);
});

test("moving the cutoff dims more objects but never changes the scope", () => {
  const none = draw({ cutoff: 0 });
  const some = draw({ cutoff: 0.5 });
  const all = draw({ cutoff: 1 });
  assert.deepEqual(none.belowCutoff, []);
  assert.deepEqual(all.belowCutoff, ["T1", "C1", "C2", "C3"]);
  assert.ok(none.belowCutoff.length < some.belowCutoff.length);
  assert.ok(some.belowCutoff.length < all.belowCutoff.length);
  assert.deepEqual(none.scope, ["T1", "C1", "C2", "C3"]);
  assert.deepEqual(some.scope, none.scope);
  assert.deepEqual(all.scope, none.scope);
  assert.equal(
    none.overlays.some((item) => item.id === "objects:below"),
    false,
  );
  assert.equal(
    all.overlays.some((item) => item.id === "objects:main"),
    false,
  );
});

test("a hidden class stops drawing but stays in the scope", () => {
  const result = draw({ cutoff: 0, hiddenClasses: new Set(["immune"]) });
  assert.deepEqual(result.hiddenByClass, ["C1"]);
  assert.equal(overlay(result, "main").shapes.polygons?.count, 3);
  assert.deepEqual(result.scope, ["T1", "C1", "C2", "C3"]);
});

test("the current object gets its own outline, tinted by confidence when asked", () => {
  const tint = confidenceTint(0.3);
  assert.deepEqual(tint, confidenceTints.doubtful);
  const result = drawObjectOverlays({
    id: "objects",
    objects,
    settings: defaultDrawSettings,
    current: { id: "C2", tint },
  });
  const current = overlay(result, "current");
  assert.deepEqual(Array.from(current.shapes.polygons?.colors ?? []), [...tint]);
  assert.ok(current.order > overlay(result, "main").order);
  assert.equal(current.style.lineWidthPx, defaultDrawSettings.widthPx + 1);
  assert.equal(
    draw().overlays.some((item) => item.id === "objects:current"),
    false,
  );
});

test("an object's own class colour wins over the engine class colour, only by class", () => {
  const own: DrawnObject = {
    id: "P1",
    kind: "cell",
    ring: square(0, 0),
    className: "other",
    classColour: [10, 20, 30, 255],
    score: 0.9,
  };
  const byClass = drawObjectOverlays({ id: "own", objects: [own], settings: defaultDrawSettings });
  assert.deepEqual(
    Array.from(byClass.overlays[0]?.shapes.polygons?.colors ?? []).slice(0, 4),
    [10, 20, 30, 255],
  );
  const byScore = drawObjectOverlays({
    id: "own",
    objects: [own],
    settings: { ...defaultDrawSettings, colourBy: "score" },
  });
  assert.deepEqual(Array.from(byScore.overlays[0]?.shapes.polygons?.colors ?? []).slice(0, 4), [
    ...scoreColour(0.9),
  ]);
});

test("an object with parts draws every part with its holes, also when it is the current one", () => {
  const hole = square(10, 10, 5);
  const parts = [{ ring: square(0, 0, 40), holes: [hole] }, { ring: square(60, 0, 20) }];
  const whole: DrawnObject = {
    id: "T1",
    kind: "region",
    ring: square(0, 0, 40),
    parts,
    className: "tumor",
    score: 0.9,
  };
  const result = drawObjectOverlays({
    id: "objects",
    objects: [whole],
    settings: { ...defaultDrawSettings, draw: "fill" },
    current: { id: "T1", tint: null },
  });
  assert.deepEqual(
    result.overlays.map(({ shapes }) => [
      shapes.polygons?.count,
      [...(shapes.polygons?.starts ?? [])],
      [...(shapes.polygons?.holeStarts ?? [])],
    ]),
    [
      [2, [0, 8, 12], [4]],
      [2, [0, 8, 12], [4]],
    ],
  );
  assert.deepEqual(result.scope, ["T1"]);
});
