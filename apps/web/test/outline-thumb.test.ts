import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fitRing,
  thumbBoxPx,
  thumbPath,
  thumbPathOf,
  thumbPointLimit,
} from "../src/annotations/outline-thumb.ts";
import type { Shape } from "../src/annotations/shapes.ts";

const extentOf = (ring: readonly (readonly [number, number])[]) => {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
};

test("a wide outline keeps its aspect ratio and sits centred in the box", () => {
  const fitted = fitRing([
    [100, 500],
    [500, 500],
    [500, 600],
    [100, 600],
  ]);
  const [left, top, right, bottom] = extentOf(fitted);
  assert.ok(Math.abs((right - left) / (bottom - top) - 4) < 1e-9);
  assert.ok(Math.abs(left - (thumbBoxPx - right)) < 1e-9);
  assert.ok(Math.abs(top - (thumbBoxPx - bottom)) < 1e-9);
  assert.ok(left >= 0 && right <= thumbBoxPx);
});

test("a tall outline fills the height and is centred across", () => {
  const [left, top, right, bottom] = extentOf(
    fitRing([
      [0, 0],
      [10, 0],
      [10, 40],
      [0, 40],
    ]),
  );
  assert.ok(Math.abs((bottom - top) / (right - left) - 4) < 1e-9);
  assert.ok(Math.abs(left - (thumbBoxPx - right)) < 1e-9);
});

test("a dense outline is capped to the point limit and keeps its shape", () => {
  const ring = Array.from({ length: 400 }, (_, index) => {
    const angle = (index / 400) * Math.PI * 2;
    return [Math.cos(angle) * 300, Math.sin(angle) * 150] as const;
  });
  const path = thumbPath(ring);
  const points = path.match(/[ML]/g)?.length ?? 0;
  assert.ok(points <= thumbPointLimit && points >= 12);
  assert.ok(path.startsWith("M") && path.endsWith("Z"));
  const numbers = (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  const xs = numbers.filter((_, index) => index % 2 === 0);
  const ys = numbers.filter((_, index) => index % 2 === 1);
  const ratio = (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
  assert.ok(Math.abs(ratio - 2) < 0.15);
});

const shapeOf = (kind: Shape["kind"], points: number[]): Shape => ({
  id: 1,
  kind,
  classKey: null,
  groupId: null,
  text: null,
  provenance: { kind: "human" },
  reviewState: "unreviewed",
  threadIds: [],
  bounds: [0, 0, 1, 1],
  points: Float32Array.from(points),
  ringStarts: Uint32Array.of(0, points.length / 2),
});

test("points and markers have no outline and a rectangle gets one", () => {
  assert.equal(thumbPathOf(shapeOf("point", [5, 5])), null);
  assert.equal(thumbPathOf(shapeOf("ruler", [0, 0, 10, 10])), null);
  const rectangle = shapeOf("rectangle", [0, 0, 30, 10]);
  const path = thumbPathOf(rectangle);
  assert.ok(path?.startsWith("M"));
  assert.equal(thumbPathOf(rectangle), path);
});
