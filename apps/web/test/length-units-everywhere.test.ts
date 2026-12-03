import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { ReviewObject } from "@parfocal/api-client";
import { defaultFakeView, setFakeView } from "@parfocal/api-client/fake";
import {
  applySavedLengthUnits,
  formatMillimetres,
  lengthUnitsNow,
  setLengthUnits,
} from "../src/measure/length-units.ts";
import { agreeWithTheAi } from "../src/screens/review/decision-mapping.ts";
import { cardText } from "../src/screens/review/decision-style.ts";

afterEach(() => {
  setFakeView(defaultFakeView);
  setLengthUnits("auto");
});

const region = { kind: "region", class_name: "Tumor", size_mm: 1.5 } as unknown as ReviewObject;

test("the objects panel and review lists show millimetres in auto and micrometres in always um", () => {
  assert.equal(formatMillimetres(1.5, 1, "auto"), "1.5 mm");
  assert.equal(formatMillimetres(1.5, 1, "um"), "1500 µm");
  assert.equal(formatMillimetres(0.45, 2, "auto"), "450 µm");
  assert.equal(formatMillimetres(0.012, 1, "auto"), "12.0 µm");
  assert.equal(formatMillimetres(0.45, 2, "um"), "450 µm");
  assert.equal(formatMillimetres(5, 1, "um"), "5000 µm");
});

test("the review card context follows the setting", () => {
  const context = () => cardText(agreeWithTheAi, region, "number").context;
  setLengthUnits("auto");
  assert.equal(context(), "1.5 mm across");
  setLengthUnits("um");
  assert.equal(context(), "1500 µm across");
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
