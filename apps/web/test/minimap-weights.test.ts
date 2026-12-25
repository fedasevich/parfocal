import assert from "node:assert/strict";
import { test } from "node:test";
import { placeMinimap } from "../src/screens/viewer-tools/minimap-placement.ts";
import {
  chromeBlocks,
  heldPlacement,
  hotWeight,
} from "../src/screens/viewer-tools/minimap-weights.ts";

const canvas = { width: 1048, height: 856 };
const full = { width: 208, height: 301 };
const _compact = { width: 162, height: 190 };

test("the weights keep the mock order and the chosen ones sit between the mock's", () => {
  assert.ok(hotWeight.tumorEdge < hotWeight.cellToCheck);
  assert.ok(hotWeight.cellToCheck < hotWeight.proposal);
  assert.ok(hotWeight.proposal < hotWeight.pin);
  assert.ok(hotWeight.pin < hotWeight.currentCell);
  assert.ok(hotWeight.currentCell < hotWeight.measurementSample);
});

test("an open thread and the cells panel block their corners", () => {
  const blocks = chromeBlocks({
    openThread: [canvas.width - 330, canvas.height - 300, 316, 280],
    cellsPanel: [0, canvas.height - 300, 260, 300],
    legend: null,
  });
  assert.equal(blocks.length, 2);
  assert.equal(placeMinimap(canvas, full, [], blocks).corner, "top-right");
});

test("the corner is held while the camera pans and applied at rest", () => {
  assert.equal(heldPlacement("bottom-left", "top-right", true), "bottom-left");
  assert.equal(heldPlacement("bottom-left", "top-right", false), "top-right");
  assert.equal(heldPlacement(null, "top-right", true), "top-right");
});
