import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cellOf, hitCell } from "../src/annotations/ai-edit.ts";
import { thumbPathOfRing } from "../src/annotations/outline-thumb.ts";
import { resultAt, resultExtent } from "../src/annotations/result-objects.ts";
import {
  insideShape,
  outerPoints,
  outlinePoints,
  shapeArea,
  shapedOf,
  shapePartsOf,
  shapePath,
  withParts,
} from "../src/annotations/shape-parts.ts";
import {
  reviewerOutlines,
  settledStageOutline,
} from "../src/screens/disagreements/reviewer-outlines.ts";
import { regionAt } from "../src/viewer/result-cell-pick.ts";
import { fatesOf } from "../src/viewer/review-fates.ts";
import { objectAtPoint } from "../src/viewer/stage-click-pick.ts";
import { placedObjects, setRegions } from "../src/viewer/stage-geometry.ts";

type Pair = [number, number];

const box = (left: number, top: number, right: number, bottom: number): Pair[] => [
  [left, top],
  [right, top],
  [right, bottom],
  [left, bottom],
  [left, top],
];

const flat = (ring: Pair[]) => ring.slice(0, -1).flat();

const outer = box(0, 0, 100, 100);
const hole = box(20, 20, 80, 80);
const ring = { type: "Polygon", coordinates: [outer, hole] };
const twoParts = {
  type: "MultiPolygon",
  coordinates: [[outer, hole], [box(200, 0, 240, 40)]],
};
const plain = { type: "Polygon", coordinates: [outer] };

const review = (object: string, kind: "region" | "cell", outline: number[], whole: unknown) =>
  ({ object, kind, number: 1, class_name: "Tumor", score: 0.9, outline, whole }) as never;

describe("the parts of a whole shape", () => {
  test("a shape without holes or parts stays a plain outline", () => {
    assert.equal(shapePartsOf(plain), undefined);
    assert.deepEqual(withParts(null), {});
    assert.deepEqual(shapedOf({ outline: flat(outer), whole: null }), { ring: flat(outer) });
  });

  test("the parts are open rings and the same object every time", () => {
    const parts = shapePartsOf(twoParts);
    assert.deepEqual(parts, [
      { ring: flat(outer), holes: [flat(hole)] },
      { ring: [200, 0, 240, 0, 240, 40, 200, 40], holes: [] },
    ]);
    assert.equal(shapePartsOf(twoParts), parts);
  });

  test("a point in a hole is outside and a point in the second part is inside", () => {
    const shape = shapedOf({ outline: flat(outer), whole: twoParts });
    const inside = (x: number, y: number) => insideShape(shape, x, y);
    assert.deepEqual([inside(10, 50), inside(50, 50), inside(220, 20)], [true, false, true]);
    assert.equal(shapeArea(shape), 10_000 - 3_600 + 1_600);
    assert.equal(outerPoints(shape).length, 16);
    assert.deepEqual(outlinePoints({ outline: flat(outer), whole: null }), flat(outer));
    assert.equal(shapePath(shape).match(/M/g)?.length, 3);
  });
});

describe("a click inside a hole", () => {
  const island = box(40, 40, 60, 60);

  test("picks no region of a result set, or the one that lies there", () => {
    const row = (number: number, points: Pair[], whole: unknown) => ({
      number,
      class_index: 0,
      score: 1,
      outline: flat(points),
      whole,
    });
    const pick = (rows: ReturnType<typeof row>[], x: number, y: number) =>
      regionAt("set", rows, [], { x, y })?.number ?? null;
    const holed = row(1, outer, ring);
    assert.equal(pick([holed], 50, 50), null);
    assert.equal(pick([holed], 10, 50), 1);
    assert.equal(pick([holed, row(2, island, null)], 50, 50), 2);
    assert.equal(pick([row(3, outer, twoParts)], 220, 20), 3);
  });

  test("picks the review object that lies there", () => {
    const around = review("T1", "region", flat(outer), ring);
    const under = review("T2", "region", flat(box(-50, -50, 150, 150)), null);
    assert.equal(objectAtPoint([around], { x: 50, y: 50 }, 0), null);
    assert.equal(objectAtPoint([around], { x: 10, y: 50 }, 0), "T1");
    assert.equal(objectAtPoint([around, under], { x: 50, y: 50 }, 0), "T2");
    assert.equal(objectAtPoint([around, under], { x: 10, y: 50 }, 0), "T1");
  });

  test("anchors no comment on the region", () => {
    const item = { id: "T1", ring: flat(outer), ...withParts(twoParts) };
    assert.equal(resultAt([item], { x: 50, y: 50 }, 1), null);
    assert.equal(resultAt([item], { x: 220, y: 20 }, 1), item);
    assert.deepEqual(resultExtent(item), [0, 0, 240, 100]);
  });

  test("picks no AI object of an annotate task", () => {
    const cell = cellOf({
      object: "T1",
      class_id: null,
      geometry: twoParts,
      check: "unchecked",
      score: null,
    } as never);
    assert.deepEqual(cell.bounds, [0, 0, 240, 100]);
    assert.equal(hitCell([cell], { x: 50, y: 50 }, 1), null);
    assert.equal(hitCell([cell], { x: 220, y: 20 }, 1), cell);
  });
});

describe("what the screens draw", () => {
  test("regions and review objects carry their parts and plain ones carry none", () => {
    const rows = [
      { number: 1, outline: flat(outer), whole: ring },
      { number: 2, outline: flat(outer), whole: null },
    ];
    const [holed, bare] = setRegions("set", rows, []);
    assert.equal(holed?.parts, shapePartsOf(ring));
    assert.equal("parts" in (bare ?? {}), false);
    const [placed] = placedObjects([
      { object: "T1", class_name: "Tumor", score: 1, outline: flat(outer), whole: twoParts },
    ]);
    assert.equal(placed?.parts?.length, 2);
  });

  test("a thumbnail draws the hole and keeps the plain picture as it was", () => {
    const thumb = thumbPathOfRing(flat(outer), shapePartsOf(ring));
    assert.equal(
      thumb,
      "M1.5 1.5L18.5 1.5L18.5 18.5L1.5 18.5ZM4.9 4.9L15.1 4.9L15.1 15.1L4.9 15.1Z",
    );
    assert.equal(thumbPathOfRing(flat(outer)), "M1.5 1.5L18.5 1.5L18.5 18.5L1.5 18.5Z");
  });

  test("a split part keeps its hole", () => {
    const edit = (object: string, geometry: unknown) =>
      ({
        object,
        geometry,
        retired: null,
        merged_into: null,
        deleted: false,
        class_id: null,
      }) as never;
    const fate = fatesOf([edit("T1a", ring), edit("T1b", plain)]).get("T1");
    assert.ok(fate?.kind === "split");
    assert.deepEqual(
      fate.parts.map((part) => part.whole),
      [ring, undefined],
    );
  });

  test("the outlines of a disagreement follow the whole shape and each part of a split", () => {
    const row = {
      object: "T1",
      answers: [],
      outlines: [
        { user_id: "a", outline: flat(outer), whole: twoParts, parts: [], whole_parts: [] },
        {
          user_id: "b",
          outline: flat(outer),
          whole: null,
          parts: [flat(outer), flat(hole)],
          whole_parts: [ring, null],
        },
      ],
    };
    const drawn = settledStageOutline(reviewerOutlines(row), "T1", {
      outline: flat(outer),
      whole: ring,
    });
    assert.deepEqual(
      drawn.map((item) => [item.id, item.shape?.length ?? 0]),
      [
        ["T1:a", 2],
        ["T1:b:0", 1],
        ["T1:b:1", 0],
        ["T1:settled", 1],
      ],
    );
  });
});
