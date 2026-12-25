import assert from "node:assert/strict";
import { test } from "node:test";
import { markOnStage } from "../src/annotations/mark-spacing.ts";

const stage = { width: 800, height: 600 };

test("a mark is shown while its place is on the stage and at least half of it is seen", () => {
  assert.equal(markOnStage({ x: 0, y: 600 }, stage), true);
  assert.equal(markOnStage({ x: 786, y: 14 }, stage), true);
});

test("a mark past any edge of the stage is hidden", () => {
  for (const at of [
    { x: -1, y: 300 },
    { x: 790, y: 300 },
    { x: 300, y: 13 },
    { x: 300, y: 601 },
  ]) {
    assert.equal(markOnStage(at, stage), false);
  }
});
