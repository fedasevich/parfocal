import assert from "node:assert/strict";
import { test } from "node:test";
import { bottomClearOf } from "../src/viewer/notice-place.ts";

const stage = { left: 52, right: 684, top: 44, bottom: 700 };
const across = { left: 380, right: 650 };

test("the notice stays above the row of buttons at the foot of the stage", () => {
  const bottom = bottomClearOf(stage, across, []);
  assert.ok(bottom <= 700 - 16 - 40);
});

test("the notice goes above a control that is taller or higher", () => {
  const typeBar = { left: 300, right: 600, top: 580, bottom: 640 };
  assert.ok(bottomClearOf(stage, across, [typeBar]) < typeBar.top);
});

test("a control beside the notice does not move it", () => {
  const beside = { left: 60, right: 200, top: 560, bottom: 690 };
  assert.equal(bottomClearOf(stage, across, [beside]), bottomClearOf(stage, across, []));
});

test("the notice never climbs past the middle of the stage", () => {
  const grid = { left: 52, right: 684, top: 100, bottom: 690 };
  assert.equal(bottomClearOf(stage, across, [grid]), bottomClearOf(stage, across, []));
});
