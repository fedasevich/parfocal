import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import {
  cellOf,
  changeOf,
  hitCell,
  type Ring,
  ringOf,
  stateOf,
} from "../src/annotations/ai-edit.ts";
import {
  loadClipper,
  paintStroke,
  strokeRegion,
  withoutTouches,
} from "../src/annotations/brush.ts";
import { closeOutline } from "../src/annotations/close-outline.ts";
import { createDocument } from "../src/annotations/document.ts";
import { polygonToGeoJson } from "../src/annotations/geojson.ts";
import { crossingEdges } from "../src/annotations/reshape.ts";
import {
  mergedWhole,
  reshapedWhole,
  splitWholes,
  type Whole,
  wholeOf,
} from "../src/annotations/whole-shape.ts";
import { settledShape } from "../src/screens/disagreements/reviewer-outlines.ts";
import { ringOfGeometry } from "../src/screens/review/outline-coords.ts";
import { copyOutline, outlineShape, pushOutline } from "../src/viewer/outline-draft.ts";

type Pair = [number, number];

const box = (left: number, top: number, right: number, bottom: number): Pair[] => [
  [left, top],
  [right, top],
  [right, bottom],
  [left, bottom],
];

const closed = (ring: Pair[]): Pair[] => [...ring, ring[0] ?? [0, 0]];

const holed = {
  type: "Polygon" as const,
  coordinates: [closed(box(0, 0, 100, 100)), closed(box(10, 10, 30, 30))],
};

const twoParts = {
  type: "MultiPolygon" as const,
  coordinates: [holed.coordinates, [closed(box(200, 0, 220, 20))]],
};

const areaOfRing = (ring: readonly (readonly number[])[]) =>
  Math.abs(
    ring.reduce((sum, [x = 0, y = 0], index) => {
      const [nx = 0, ny = 0] = ring[(index + 1) % ring.length] ?? [];
      return sum + x * ny - nx * y;
    }, 0),
  ) / 2;

const areaOf = (whole: Whole) =>
  (whole.type === "Polygon" ? [whole.coordinates] : whole.coordinates).reduce(
    (sum, [outer = [], ...holes]) =>
      sum + areaOfRing(outer) - holes.reduce((inner, hole) => inner + areaOfRing(hole), 0),
    0,
  );

const close = (found: number, wanted: number) =>
  assert.ok(Math.abs(found - wanted) < 1, `${found} is not ${wanted}`);

const holeCount = (whole: Whole) =>
  (whole.type === "Polygon" ? [whole.coordinates] : whole.coordinates).reduce(
    (sum, rings) => sum + rings.length - 1,
    0,
  );

describe("AI regions with holes and several parts", () => {
  before(loadClipper);

  test("only a shape with holes or parts is more than its outline", () => {
    assert.equal(wholeOf({ type: "Polygon", coordinates: [closed(box(0, 0, 9, 9))] }), undefined);
    assert.equal(wholeOf(holed), holed);
    assert.equal(wholeOf(twoParts), twoParts);
  });

  test("a new type or a deletion sends the region with its holes and parts", () => {
    for (const geometry of [holed, twoParts]) {
      const cell = cellOf({
        object: "T1",
        kind: "region",
        number: 1,
        class_id: "tumour",
        score: null,
        probabilities: null,
        geometry,
        check: "unchecked",
      } as unknown as Parameters<typeof cellOf>[0]);
      assert.equal(cell.ring.length, 4);
      const change = changeOf({ ...stateOf(cell), classId: "stroma" }, null);
      assert.deepEqual(change.geometry, geometry);
      assert.deepEqual(changeOf({ ...stateOf(cell), deleted: true }, 3).geometry, geometry);
    }
  });

  test("moving a region moves its holes and parts", () => {
    const ring = ringOf(twoParts);
    const moved = reshapedWhole(
      twoParts,
      ring,
      ring.map(([x, y]) => [x + 5, y - 2] as const),
    );
    assert.equal(moved.type, "MultiPolygon");
    close(areaOf(moved), areaOf(twoParts));
    assert.deepEqual(moved.coordinates[0]?.[1]?.[0], [15, 8]);
  });

  test("a new outline keeps the holes inside it and the other parts", () => {
    const ring = ringOf(twoParts);
    const wider: Ring = box(0, 0, 150, 100);
    const found = reshapedWhole(twoParts, ring, wider);
    close(areaOf(found), 15000 - 400 + 400);
    assert.equal(holeCount(found), 1);
    assert.deepEqual(
      ringOfGeometry(found)
        ?.map(({ x }) => x)
        .sort((a, b) => a - b),
      [0, 0, 150, 150],
    );
    const through = reshapedWhole(holed, ringOf(holed), box(20, 0, 100, 100));
    close(areaOf(through), 8000 - 200);
  });

  test("a merge and a split keep the holes", () => {
    const beside: Ring = box(100, 0, 150, 100);
    const merged = mergedWhole([{ ring: ringOf(holed), whole: holed }, { ring: beside }]);
    assert.ok(merged);
    close(areaOf(merged), 15000 - 400);
    assert.equal(holeCount(merged), 1);
    assert.equal(mergedWhole([{ ring: beside }, { ring: box(150, 0, 160, 100) }]), undefined);
    const parts = splitWholes(twoParts, [box(0, 0, 49, 100), box(51, 0, 100, 100)]);
    assert.deepEqual(
      parts.map((part) => Math.round(areaOf(part))),
      [4900 - 400 + 400, 4900],
    );
  });
});

describe("an adjudicator who redraws a region", () => {
  before(loadClipper);

  test("keeps its hole and parts, also when the outline is put back", () => {
    const started = { ...copyOutline("T1", ringOf(twoParts)), whole: twoParts };
    const redrawn = outlineShape(pushOutline(started, box(0, 0, 150, 100)));
    assert.equal(redrawn.type, "MultiPolygon");
    close(areaOf(redrawn), 15000);
    assert.equal(holeCount(redrawn as Whole), 1);
    assert.equal(settledShape({ outline: [0, 0, 9, 0, 9, 9], whole: twoParts }), twoParts);
    assert.equal(settledShape({ outline: [0, 0, 9, 0, 9, 9], whole: null }).type, "Polygon");
  });
});

describe("AI cells that are points", () => {
  test("a point is read, found under the pointer and saved as a point", () => {
    const geometry = { type: "Point", coordinates: [40, 50] };
    const object = {
      object: "C1",
      kind: "cell",
      number: 1,
      class_id: "tumour",
      score: null,
      probabilities: null,
      geometry,
      check: "unchecked",
    } as unknown as Parameters<typeof cellOf>[0];
    const cell = cellOf(object);
    assert.deepEqual(cell.centre, { x: 40, y: 50 });
    assert.equal(hitCell([cell], { x: 42, y: 51 }, 4)?.object, "C1");
    assert.deepEqual(changeOf({ ...stateOf(cell), classId: "stroma" }, null).geometry, geometry);
  });
});

describe("outlines that cross themselves", () => {
  before(loadClipper);

  const closedOf = (points: number[]) =>
    new Promise<Float32Array[]>((resolve, reject) => {
      const saved: Float32Array[] = [];
      closeOutline(Float32Array.from(points), (outline) => saved.push(outline), reject);
      setImmediate(() => resolve(saved));
    });

  test("a clean outline is saved as it was drawn", async () => {
    const [only, ...rest] = await closedOf([0, 0, 10, 0, 10, 10, 0, 10]);
    assert.deepEqual([...(only ?? [])], [0, 0, 10, 0, 10, 10, 0, 10]);
    assert.equal(rest.length, 0);
  });

  test("a stroke that ends past its start loses only the crossing tip", async () => {
    const saved = await closedOf([0, 0, 100, 0, 100, 100, 0, 100, 1, -3, 4, -3]);
    assert.equal(saved.length, 1);
    const ring = polygonToGeoJson(saved[0] ?? new Float32Array()).coordinates[0] ?? [];
    assert.deepEqual(crossingEdges(ring.slice(0, -1).map(([x, y]) => [x, y] as const)), []);
    assert.ok(Math.abs(areaOfRing(ring) - 10000) < 100);
  });

  test("a figure of eight becomes two outlines", async () => {
    const saved = await closedOf([0, 0, 100, 100, 100, 0, 0, 100]);
    assert.equal(saved.length, 2);
  });
});

describe("how large a painted map gets", () => {
  before(loadClipper);

  const wave = (left: number, top: number) =>
    Array.from({ length: 60 }, (_, index) => ({
      x: left + index * 6,
      y: top + Math.sin(index / 6) * 30,
    }));

  test("two hundred strokes of 60 samples take less than half of the points the server allows", () => {
    let doc = createDocument();
    for (let index = 0; index < 200; index += 1) {
      doc = paintStroke(doc, {
        points: wave((index % 10) * 500, Math.floor(index / 10) * 200),
        diameter: 24,
        mode: "paint",
        classKey: null,
      });
    }
    const [map] = [...doc.shapes.values()];
    const points = (map?.points.length ?? 0) / 2;
    assert.ok(points > 0 && points < 50000, `${points} points`);
  });

  test("the painted strip stays within a twentieth of the brush radius", () => {
    const [outer = []] = strokeRegion(wave(0, 0), 24);
    const centre = wave(0, 0);
    for (const point of outer) {
      const [x, y] = [point.x / 64, point.y / 64];
      const near = Math.min(
        ...centre.slice(1).map((end, index) => {
          const start = centre[index] ?? end;
          const [dx, dy] = [end.x - start.x, end.y - start.y];
          const share = ((x - start.x) * dx + (y - start.y) * dy) / (dx * dx + dy * dy);
          const t = Math.max(0, Math.min(1, share));
          return Math.hypot(x - start.x - t * dx, y - start.y - t * dy);
        }),
      );
      assert.ok(Math.abs(near - 12) < 0.6, `${near}`);
    }
  });

  test("a ring that touches itself in a point becomes two rings", () => {
    const at = (x: number, y: number) => ({ x, y });
    const eight = [
      at(0, 0),
      at(8, 0),
      at(8, 8),
      at(16, 8),
      at(16, 16),
      at(8, 16),
      at(8, 8),
      at(0, 8),
    ];
    assert.deepEqual(
      withoutTouches(eight).map((ring) => ring.map(({ x, y }) => [x, y])),
      [
        [
          [8, 8],
          [16, 8],
          [16, 16],
          [8, 16],
        ],
        [
          [0, 0],
          [8, 0],
          [8, 8],
          [0, 8],
        ],
      ],
    );
  });

  test("a ring whose corner lies on its own edge becomes two rings", () => {
    const at = (x: number, y: number) => ({ x, y });
    const ring = [at(0, 0), at(20, 0), at(20, 10), at(10, 0), at(0, 10)];
    assert.deepEqual(
      withoutTouches(ring)
        .map((part) => part.length)
        .sort(),
      [3, 3],
    );
  });

  test("a painted map keeps its exact points when it is stored far from the corner", () => {
    const doc = paintStroke(createDocument(), {
      points: wave(150000, 150000),
      diameter: 6,
      mode: "paint",
      classKey: null,
    });
    const [map] = [...doc.shapes.values()];
    assert.ok(map);
    for (const value of map.points) assert.equal(value * 64, Math.round(value * 64));
  });
});
