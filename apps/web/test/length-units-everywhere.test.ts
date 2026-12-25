import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { defaultFakeView, setFakeView } from "@parfocal/api-client/fake";
import {
  applySavedLengthUnits,
  formatMillimetres,
  lengthUnitsNow,
  setLengthUnits,
} from "../src/measure/length-units.ts";
import { objectSize } from "../src/screens/review/decision-style.ts";

afterEach(() => {
  setFakeView(defaultFakeView);
  setLengthUnits("auto");
});

test("the objects panel and review lists show millimetres in auto and micrometres in always um", () => {
  assert.equal(formatMillimetres(1.5, 1, "auto"), "1.5 mm");
  assert.equal(formatMillimetres(1.5, 1, "um"), "1500 µm");
  assert.equal(formatMillimetres(0.45, 2, "auto"), "450 µm");
  assert.equal(formatMillimetres(0.012, 1, "auto"), "12.0 µm");
  assert.equal(formatMillimetres(0.45, 2, "um"), "450 µm");
  assert.equal(formatMillimetres(5, 1, "um"), "5000 µm");
});

test("the size on the review card follows the setting", () => {
  const size = () => objectSize({ size_mm: 1.5 });
  setLengthUnits("auto");
  assert.equal(size(), "1.5 mm");
  setLengthUnits("um");
  assert.equal(size(), "1500 µm");
  assert.equal(objectSize({ size_mm: 0.074 }), "74 µm");
  assert.equal(objectSize({ size_mm: 0.0745 }), "74.5 µm");
  assert.equal(objectSize({ size_mm: null }), null);
});

test("a saved server value is applied at start without opening Settings", () => {
  setLengthUnits("auto");
  assert.equal(lengthUnitsNow(), "auto");
  applySavedLengthUnits("um");
  assert.equal(lengthUnitsNow(), "um");
  assert.equal(formatMillimetres(2.5, 1, lengthUnitsNow()), "2500 µm");
  applySavedLengthUnits("auto");
  assert.equal(lengthUnitsNow(), "auto");
  applySavedLengthUnits(undefined);
  assert.equal(lengthUnitsNow(), "auto");
});
