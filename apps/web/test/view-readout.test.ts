import assert from "node:assert/strict";
import { test } from "node:test";
import { formatScreenScale, viewReadout } from "../src/viewer/view-readout.ts";

test("a slide with a pixel size reads its magnification", () => {
  assert.deepEqual(viewReadout(10, 0), { text: "10×", calibrated: true });
  assert.deepEqual(viewReadout(2.5, -2), { text: "2.5×", calibrated: true });
});

test("a slide with no pixel size reads screen pixels per slide pixel, never empty", () => {
  assert.deepEqual(viewReadout(null, 0), { text: "100%", calibrated: false });
  assert.deepEqual(viewReadout(null, 1), { text: "200%", calibrated: false });
  assert.deepEqual(viewReadout(null, -2), { text: "25%", calibrated: false });
  assert.deepEqual(viewReadout(null, 0.5), { text: "141%", calibrated: false });
});

test("the readout changes with every zoom step", () => {
  const steps = [-1, -0.5, 0, 0.5, 1, 1.5, 2].map((zoom) => viewReadout(null, zoom).text);
  assert.equal(new Set(steps).size, steps.length);
  assert.ok(steps.every((text) => text !== ""));
});

test("a far zoomed out slide keeps a readable percentage", () => {
  assert.equal(formatScreenScale(2 ** -8), "0.39%");
  assert.equal(formatScreenScale(2 ** -4), "6.3%");
  assert.equal(formatScreenScale(2 ** -3), "13%");
});

test("a scale that is not a positive number gives no text", () => {
  assert.equal(formatScreenScale(0), "");
  assert.equal(formatScreenScale(Number.NaN), "");
});
