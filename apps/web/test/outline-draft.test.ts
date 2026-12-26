import assert from "node:assert/strict";
import { test } from "node:test";
import { handleIndices, type Ring, simplifyRing } from "../src/annotations/ai-edit.ts";
import { loadClipper } from "../src/annotations/brush.ts";
import {
  crossingEdges,
  insertRingPoint,
  moveRingPoint,
  removeRingPoints,
  ringMidpoints,
} from "../src/annotations/reshape.ts";
import type { Whole } from "../src/annotations/whole-shape.ts";
import {
  canRemoveOutlinePoint,
  outlineChanged,
  outlineHandles,
  outlineIsOriginal,
  outlineRing,
  outlineShape,
  pushOutline,
  pushSketch,
  redoOutline,
  redoSketch,
  removeOutlinePoint,
  resetOutline,
  ringOfPoints,
  selectOutlinePoint,
  shownHandles,
  sketchPoints,
  startOutline,
  startSketch,
  undoOutline,
  undoSketch,
} from "../src/viewer/outline-draft.ts";

const square: Ring = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];

test("a square has no crossing and a bowtie crosses on two edges", () => {
  assert.deepEqual(crossingEdges(square), []);
  const bowtie = moveRingPoint(square, 2, { x: 0, y: 10 });
  const swapped = moveRingPoint(bowtie, 3, { x: 10, y: 10 });
  assert.deepEqual(crossingEdges(swapped), [1, 3]);
});

test("a point dropped on a far edge counts as a crossing, as the server check does", () => {
  const pentagon: Ring = [...square.slice(0, 3), [5, 12], [0, 10]];
  const touching = moveRingPoint(pentagon, 3, { x: 5, y: 0 });
  assert.ok(crossingEdges(touching).length > 0);
  assert.deepEqual(crossingEdges(pentagon), []);
});

test("a midpoint inserts a point after its edge and removal stops at three points", () => {
  const midpoints = ringMidpoints(square);
  assert.deepEqual(midpoints[3], { from: 3, at: { x: 0, y: 5 } });
  const added = insertRingPoint(square, 0, { x: 5, y: -2 });
  assert.deepEqual(added[1], [5, -2]);
  assert.equal(added.length, 5);
  const triangle = removeRingPoints(square, [1]);
  assert.equal(triangle?.length, 3);
  assert.equal(removeRingPoints(triangle ?? [], [0]), null);
});

test("the draft steps back and forth and knows when it is back at the start", () => {
  let draft = startOutline("R1", square);
  assert.equal(outlineChanged(draft), false);
  draft = pushOutline(draft, moveRingPoint(square, 0, { x: -1, y: -1 }));
  draft = pushOutline(draft, insertRingPoint(outlineRing(draft), 0, { x: 5, y: -3 }));
  assert.equal(outlineRing(draft).length, 5);
  draft = undoOutline(draft);
  assert.equal(outlineRing(draft).length, 4);
  assert.equal(outlineChanged(draft), true);
  draft = undoOutline(undoOutline(draft));
  assert.equal(outlineChanged(draft), false);
  draft = redoOutline(draft);
  assert.deepEqual(outlineRing(draft)[0], [-1, -1]);
  assert.equal(pushOutline(draft, outlineRing(draft)), draft);
});

test("handles of a long outline keep their places in the full ring", () => {
  const circle: Ring = Array.from({ length: 80 }, (_, index) => {
    const angle = (index / 80) * Math.PI * 2;
    return [Math.cos(angle) * 100, Math.sin(angle) * 100] as const;
  });
  const kept = handleIndices(circle);
  assert.equal(kept.length, 32);
  assert.deepEqual(
    kept.map((index) => circle[index]),
    simplifyRing(circle),
  );
  const moved = moveRingPoint(circle, kept[3] ?? 0, { x: 0, y: 0 });
  const unchanged = moved.filter((point, index) => point === circle[index]);
  assert.equal(unchanged.length, 79);
});

const circleOf = (count: number): Ring =>
  Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;
    return [Math.cos(angle) * 100, Math.sin(angle) * 100] as const;
  });

test("one moved point of a 200-point region leaves the other 199 and its holes as they were", async () => {
  await loadClipper();
  const ring = circleOf(200).map(([x, y]) => [x + 1000 / 3, y + 1000 / 7] as const);
  const hole = [
    [330.1, 140.2],
    [340.3, 140.2],
    [340.3, 150.4],
    [330.1, 140.2],
  ];
  const island = [
    [900.7, 900.1],
    [950.2, 900.1],
    [950.2, 950.9],
    [900.7, 900.1],
  ];
  const closed = [...ring, ring[0] ?? [0, 0]].map(([x, y]) => [x, y]);
  const whole = { type: "MultiPolygon", coordinates: [[closed, hole], [island]] } as Whole;
  const draft = startOutline("R1", ring, ring, whole);
  assert.equal(outlineChanged(draft), false);
  const moved = pushOutline(draft, moveRingPoint(outlineRing(draft), 50, { x: 334, y: 260 }));
  const saved = outlineShape(moved);
  assert.equal(saved.type, "MultiPolygon");
  const [[outer = [], ...holes] = [], ...others] = saved.coordinates as number[][][][];
  assert.deepEqual(outer[50], [334, 260]);
  assert.deepEqual(outer.toSpliced(50, 1), closed.toSpliced(50, 1));
  assert.deepEqual(holes, [hole]);
  assert.deepEqual(others, [[island]]);
  const single = outlineShape(pushOutline(startOutline("R1", ring), outlineRing(moved)));
  assert.deepEqual((single.coordinates[0] as number[][]).toSpliced(50, 1), closed.toSpliced(50, 1));
});

test("a long outline shows few handles, and the held and the picked point always", () => {
  assert.equal(outlineHandles(circleOf(64)).length, 64);
  const thinned = outlineHandles(circleOf(200));
  assert.equal(thinned.length, 32);
  const hidden = Array.from({ length: 200 }, (_, index) => index).find(
    (index) => !thinned.includes(index),
  );
  assert.ok(hidden !== undefined);
  assert.ok(shownHandles(thinned, null, hidden).includes(hidden));
  assert.equal(shownHandles(thinned, { index: hidden, added: false }, hidden).length, 33);
  assert.deepEqual(shownHandles([0, 4, 9], { index: 5, added: true }, 5), [0, 4, 5, 10]);
});

test("a reset goes back to the first outline", () => {
  const long = circleOf(80);
  const edited = startOutline("R1", square, long);
  assert.equal(outlineIsOriginal(edited), false);
  const back = resetOutline(edited);
  assert.equal(outlineIsOriginal(back), true);
  assert.equal(outlineChanged(back), true);
  assert.deepEqual(outlineRing(undoOutline(back)), square);
});

test("a sketch steps back and forth, and a new point drops what was undone", () => {
  let sketch = startSketch(true);
  const points = [
    { x: 0, y: 0 },
    { x: 5, y: 0 },
    { x: 5, y: 5 },
  ];
  for (let count = 1; count <= 3; count += 1) sketch = pushSketch(sketch, points.slice(0, count));
  sketch = undoSketch(undoSketch(sketch));
  assert.equal(sketchPoints(sketch).length, 1);
  assert.equal(sketchPoints(redoSketch(sketch)).length, 2);
  sketch = pushSketch(sketch, [...sketchPoints(sketch), { x: 9, y: 9 }]);
  assert.equal(redoSketch(sketch), sketch);
  assert.deepEqual(ringOfPoints([1, 2, 3, 4]), [
    [1, 2],
    [3, 4],
  ]);
});

test("the selected point is removed with one undo step, and a triangle keeps its points", () => {
  const picked = selectOutlinePoint(startOutline("T1", square), 1);
  assert.equal(outlineChanged(picked), false);
  assert.equal(canRemoveOutlinePoint(startOutline("T1", square)), false);
  assert.equal(canRemoveOutlinePoint(picked), true);
  const removed = removeOutlinePoint(picked);
  assert.deepEqual(outlineRing(removed), [square[0], square[2], square[3]]);
  assert.equal(removed.selected, null);
  const triangle = selectOutlinePoint(removed, 0);
  assert.equal(canRemoveOutlinePoint(triangle), false);
  assert.equal(outlineRing(removeOutlinePoint(triangle)).length, 3);
  const back = undoOutline(triangle);
  assert.deepEqual(outlineRing(back), square);
  assert.equal(back.selected, null);
});
