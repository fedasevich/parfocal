import assert from "node:assert/strict";
import { test } from "node:test";
import { framedArea, outlineArea, reviewMinSide } from "../src/viewer/stage-geometry.ts";

const tiny = [100, 100, 160, 100, 160, 160, 100, 160];

test("a tiny outline keeps its old padded area without a minimum", () => {
  const area = outlineArea(tiny);
  assert.equal(area?.width, 120);
});

test("a tiny outline opens on at least the review minimum so it is not a blur", () => {
  const area = outlineArea(tiny, reviewMinSide);
  assert.equal(area?.width, reviewMinSide);
  assert.equal(area?.height, reviewMinSide);
  assert.equal((area?.x ?? 0) + reviewMinSide / 2, 130);
});

test("a large outline is not changed by the minimum", () => {
  const large = [0, 0, 1000, 0, 1000, 1000, 0, 1000];
  assert.equal(outlineArea(large, reviewMinSide)?.width, 2000);
});

test("framedArea tightens and widens around the same centre for zoom around the object", () => {
  const base = { x: 100, y: 200, width: 800, height: 800 };
  assert.equal(framedArea(null, "tight"), null);
  assert.deepEqual(framedArea(base, "fit"), base);
  const tight = framedArea(base, "tight");
  assert.equal(tight?.width, 500);
  assert.equal(tight?.height, 500);
  assert.equal((tight?.x ?? 0) + (tight?.width ?? 0) / 2, 500);
  assert.equal((tight?.y ?? 0) + (tight?.height ?? 0) / 2, 600);
  const context = framedArea(base, "context");
  assert.ok(context !== null && context.width > base.width);
  assert.equal(Math.round((context?.x ?? 0) + (context?.width ?? 0) / 2), 500);
  assert.equal(Math.round((context?.y ?? 0) + (context?.height ?? 0) / 2), 600);
});
