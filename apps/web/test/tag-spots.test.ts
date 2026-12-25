import assert from "node:assert/strict";
import { test } from "node:test";
import { chipTop, placeTags, type TagWish } from "../src/viewer/tag-spots.ts";

const view = { width: 800, height: 600 };
const wish = (id: string, left: number, top: number): TagWish => ({
  id,
  region: { left, top, right: left + 100, bottom: top + 100 },
  width: 60,
  height: 20,
});

test("a tag alone sits right of the top corner of its region", () => {
  assert.deepEqual(placeTags([wish("T1", 100, 100)], view).get("T1"), { left: 208, top: 100 });
});

test("tags of regions in one place take different spots, and the one with no spot left is not placed", () => {
  const wishes = Array.from({ length: 7 }, (_, index) => wish(`T${index + 1}`, 300, 300));
  const placed = placeTags(wishes, view);
  assert.equal(placed.size, 6);
  assert.equal(placed.has("T7"), false);
  const spots = new Set([...placed.values()].map(({ left, top }) => `${left},${top}`));
  assert.equal(spots.size, 6);
});

test("a region off the screen takes no spot from one on it", () => {
  const off = wish("T1", -200, 100);
  assert.deepEqual([...placeTags([off, wish("T2", 100, 100)], view).keys()], ["T2"]);
});

test("the chip stays out of the kept strips while its cells are in view and leaves with them", () => {
  const kept = { top: 56, bottom: 64 };
  assert.equal(chipTop(20, 50, view, kept), 56);
  assert.equal(chipTop(300, 50, view, kept), 300);
  assert.equal(chipTop(540, 50, view, kept), 486);
  assert.equal(chipTop(-80, 50, view, kept), -80);
  assert.equal(chipTop(700, 50, view, kept), 700);
});
