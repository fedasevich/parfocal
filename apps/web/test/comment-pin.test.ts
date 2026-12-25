import assert from "node:assert/strict";
import { test } from "node:test";
import { isClick, pinOnScreen, pinTitle, slidePoint } from "../src/screens/review/comment-pin.ts";

const camera = { x: 700, y: 900, scale: 0.5 };
const size = { width: 800, height: 600 };

test("the pin draws back at the clicked screen point", () => {
  const point = slidePoint(camera, size, { x: 123, y: 456 });
  const back = pinOnScreen(camera, size, point);
  assert.ok(Math.abs(back.x - 123) < 0.1);
  assert.ok(Math.abs(back.y - 456) < 0.1);
});

test("a drag past the slop is a pan, not a click", () => {
  assert.equal(isClick({ x: 10, y: 10 }, { x: 12, y: 12 }), true);
  assert.equal(isClick({ x: 10, y: 10 }, { x: 20, y: 10 }), false);
});

test("a long first line is cut to the 120 character title limit", () => {
  const title = pinTitle("a".repeat(200));
  assert.equal(title.length, 120);
  assert.ok(title.endsWith("…"));
});
