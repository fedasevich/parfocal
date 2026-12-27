import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCellIndex, rowAt, rowsInBox, rowsInLoop } from "../src/viewer/count/cell-index.ts";
import {
  countNumbers,
  hiddenRows,
  inGroup,
  mergedState,
  ringArea,
  stepUndefined,
  undefinedCells,
} from "../src/viewer/count/count-model.ts";
import { outerLine } from "../src/viewer/count/outer-line.ts";

const negative = 0;
const undefinedState = 1;
const positive = 2;
const numberOf = (row: number) => row + 1;
const rowOf = (cell: number) => cell - 1;

const edit = (state: "positive" | "negative", hides: number[] = []) => ({
  key: `e-${hides.join()}`,
  kind: "add" as const,
  outline: [],
  hides,
  state,
  darkness: null,
  inside: true,
  by: null,
  at: null,
});

test("merged cells leave the count and the new cell joins it", () => {
  const states = Uint8Array.of(positive, positive, negative, undefinedState);
  const edits = [edit("positive", [1, 2]), edit("negative")];
  const numbers = countNumbers({
    states,
    hidden: hiddenRows(4, rowOf, edits, []),
    edits,
    graded: false,
    cutoffs: [0.2],
  });
  assert.equal(numbers.positive, 1);
  assert.equal(numbers.negative, 2);
  assert.equal(numbers.counted, 3);
  assert.equal(numbers.low, 1 / 4);
  assert.equal(numbers.high, 2 / 4);
});

test("cells outside the regions are not counted and not walked", () => {
  const states = Uint8Array.of(positive, undefinedState, undefinedState);
  const hidden = hiddenRows(3, rowOf, [], [2]);
  assert.deepEqual(undefinedCells(states, hidden, numberOf), [3]);
});

test("an empty count has no share and no range", () => {
  const nothing = { states: new Uint8Array(0), hidden: new Uint8Array(0), edits: [] };
  const numbers = countNumbers({ ...nothing, graded: false, cutoffs: [0.2] });
  assert.equal(numbers.positiveShare, null);
  assert.equal(numbers.low, null);
});

test("the walk goes on from a cell that is no longer undefined and wraps around", () => {
  assert.equal(stepUndefined([4, 9, 12], null, 1), 4);
  assert.equal(stepUndefined([4, 9, 12], 6, 1), 9);
  assert.equal(stepUndefined([4, 9, 12], 12, 1), 4);
  assert.equal(stepUndefined([4, 9, 12], 4, -1), 12);
  assert.equal(stepUndefined([4], 4, 1), null);
  assert.equal(stepUndefined([], 4, 1), null);
});

test("a merge keeps the state its cells share and asks when they differ", () => {
  assert.equal(mergedState([positive, 4]), "positive");
  assert.equal(mergedState([negative, negative]), "negative");
  assert.equal(mergedState([negative, positive]), null);
  assert.equal(mergedState([undefinedState, undefinedState]), null);
});

test("one group is shown at a time", () => {
  assert.ok(inGroup("positive", 5, false));
  assert.ok(inGroup("by-hand", negative, true));
  assert.ok(!inGroup("by-cutoff", negative, true));
  assert.ok(!inGroup("undefined", positive, false));
});

const centres = {
  count: 4,
  x: Float32Array.of(10, 20, 30, 200),
  y: Float32Array.of(10, 20, 10, 200),
};

test("a box and a loop select by the centre of a cell", () => {
  const index = buildCellIndex(centres);
  assert.deepEqual(rowsInBox(index, { x: 25, y: 25 }, { x: 5, y: 5 }), [0, 1]);
  const triangle = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 0, y: 25 },
  ];
  assert.deepEqual(rowsInLoop(index, triangle), [0]);
  assert.deepEqual(rowsInLoop(index, triangle.slice(1)), []);
});

test("a click takes the cell it lies in before a nearer centre", () => {
  const index = buildCellIndex(centres);
  const rings = [
    [0, 0, 19, 0, 19, 19, 0, 19],
    [18, 18, 22, 18, 22, 22, 18, 22],
  ];
  const ringOf = (row: number) => rings[row] ?? null;
  assert.equal(rowAt(index, { x: 17, y: 17 }, 5, 30, ringOf), 0);
  assert.equal(rowAt(index, { x: 23, y: 23 }, 5, 30, ringOf), 1);
  assert.equal(rowAt(index, { x: 100, y: 100 }, 5, 30, ringOf), null);
});

test("two hundred thousand cells are selected quickly", () => {
  const count = 200_000;
  const side = Math.ceil(Math.sqrt(count));
  const x = Float32Array.from({ length: count }, (_, row) => (row % side) * 20);
  const y = Float32Array.from({ length: count }, (_, row) => Math.floor(row / side) * 20);
  const index = buildCellIndex({ count, x, y });
  const started = performance.now();
  const found = rowsInBox(index, { x: 1000, y: 1000 }, { x: 1400, y: 1400 });
  assert.equal(found.length, 21 * 21);
  assert.ok(performance.now() - started < 50);
});

test("the outline moves outward whichever way the ring turns and keeps its closing point", () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10, 0, 0];
  const reversed = [0, 0, 0, 10, 10, 10, 10, 0, 0, 0];
  for (const ring of [square, reversed]) {
    const outer = outerLine(ring, 1);
    assert.ok(Math.abs(ringArea(outer) - 144) < 0.01, String(ringArea(outer)));
    assert.deepEqual([outer[8], outer[9]], [outer[0], outer[1]]);
  }
});
