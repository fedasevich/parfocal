import assert from "node:assert/strict";
import { test } from "node:test";
import { panned, placeBar, stripStep } from "../src/screens/review/cell-jump.ts";

test("the bar keeps its margin from a cell box near every edge of the stage", () => {
  const size = { width: 1000, height: 700 };
  const bar = { width: 760, height: 48 };
  const radius = 40;
  const margin = 24;
  const near = [
    { x: 30, y: 350 },
    { x: 970, y: 350 },
    { x: 500, y: 30 },
    { x: 500, y: 670 },
    { x: 30, y: 30 },
    { x: 970, y: 670 },
  ];
  for (const cell of near) {
    const box = placeBar(cell, radius, bar, size, margin);
    const apartVertically =
      box.top >= cell.y + radius + margin || box.top + box.height <= cell.y - radius - margin;
    const apartSideways =
      box.left >= cell.x + radius + margin || box.left + box.width <= cell.x - radius - margin;
    assert.ok(apartVertically || apartSideways, `${cell.x},${cell.y}`);
    assert.ok(box.left >= 0 && box.left + box.width <= size.width);
    assert.ok(box.top >= 0 && box.top + box.height <= size.height);
  }
});

test("the bar moves beside a tall cell when neither the top nor the bottom has room", () => {
  const size = { width: 1000, height: 300 };
  const bar = { width: 400, height: 48 };
  const cell = { x: 200, y: 150 };
  const box = placeBar(cell, 110, bar, size, 24);
  assert.ok(box.left >= cell.x + 110 + 24);
  assert.ok(box.left + box.width <= size.width);
});

test("shift and an arrow pans the camera by a fixed screen distance", () => {
  const camera = { x: 100, y: 100, scale: 2 };
  assert.deepEqual(panned(camera, "right"), { x: 148, y: 100, scale: 2 });
  assert.deepEqual(panned(camera, "up"), { x: 100, y: 52, scale: 2 });
});

const strip = Array.from({ length: 30 }, (_, index) => `C${index + 1}`);

test("left and right step one cell in the strip and stop at its ends", () => {
  assert.equal(stripStep(strip, "C5", "right", 13), "C6");
  assert.equal(stripStep(strip, "C5", "left", 13), "C4");
  assert.equal(stripStep(strip, "C1", "left", 13), "C1");
  assert.equal(stripStep(strip, "C30", "right", 13), "C30");
});

test("up and down step one row of the strip", () => {
  assert.equal(stripStep(strip, "C5", "down", 13), "C18");
  assert.equal(stripStep(strip, "C18", "up", 13), "C5");
  assert.equal(stripStep(strip, "C5", "up", 13), "C5");
  assert.equal(stripStep(strip, "C18", "down", 13), "C30");
  assert.equal(stripStep(strip, "C28", "down", 13), "C28");
});

test("up and down step one cell when the strip is a single row", () => {
  const row = strip.slice(0, 12);
  assert.equal(stripStep(row, "C5", "down", 13), "C6");
  assert.equal(stripStep(row, "C5", "up", 13), "C4");
  assert.equal(stripStep(row, "C12", "down", 13), "C12");
});

test("with no cell picked the strip starts at its first cell", () => {
  assert.equal(stripStep(strip, undefined, "right", 13), "C1");
  assert.equal(stripStep(strip, "T1", "down", 13), "C1");
  assert.equal(stripStep([], undefined, "right", 13), undefined);
});
