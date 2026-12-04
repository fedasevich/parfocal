import assert from "node:assert/strict";
import { test } from "node:test";
import type { ResultStatus } from "@parfocal/api-client";
import {
  caseSlidesOf,
  compareChoiceOf,
  compareChoiceValue,
  compareTarget,
  firstCompareChoice,
} from "../src/screens/project/compare-setup.ts";

const set = (id: string, status: ResultStatus = "ready", region_count = 1) => ({
  id,
  status,
  region_count,
});

test("a compare choice survives the trip through the radio value", () => {
  for (const choice of [
    { kind: "slide", slideId: "a1", setId: "s2" },
    { kind: "slide", slideId: "a2", setId: undefined },
    { kind: "later" },
  ] as const) {
    assert.deepEqual(compareChoiceOf(compareChoiceValue(choice)), choice);
  }
  assert.equal(compareChoiceOf("slide|a1"), null);
  assert.equal(compareChoiceOf("other|a1|s1"), null);
});

test("the setup starts on another ready set of the same slide, as Compare did before", () => {
  const sets = [set("s1"), set("s2", "importing"), set("s3", "ready", 0), set("s4")];
  assert.deepEqual(firstCompareChoice("a1", "s1", sets, ["a2"]), {
    kind: "slide",
    slideId: "a1",
    setId: "s4",
  });
});

test("with no other set the setup starts on the next slide of the case, then on picking later", () => {
  assert.deepEqual(firstCompareChoice("a1", "s1", [set("s1")], ["a2", "a3"]), {
    kind: "slide",
    slideId: "a2",
    setId: undefined,
  });
  assert.deepEqual(firstCompareChoice("a1", "s1", [set("s1")], []), { kind: "later" });
});

test("the chosen right side becomes the compare address", () => {
  assert.deepEqual(compareTarget("s1", { kind: "slide", slideId: "a1", setId: "s2" }), {
    setId: "s1",
    withSlideId: "a1",
    withSetId: "s2",
  });
  assert.deepEqual(compareTarget("s1", { kind: "later" }), {
    setId: "s1",
    withSlideId: undefined,
    withSetId: undefined,
  });
});

test("the case offers its other slides and a loose slide offers none", () => {
  const slides = [
    { id: "a1", folder_name: "C1" },
    { id: "a2", folder_name: "C1" },
    { id: "b1", folder_name: "C2" },
    { id: "l1", folder_name: null },
    { id: "l2", folder_name: null },
  ];
  const [first, , , loose] = slides;
  assert.ok(first !== undefined && loose !== undefined);
  assert.deepEqual(
    caseSlidesOf(slides, first).map((slide) => slide.id),
    ["a2"],
  );
  assert.deepEqual(caseSlidesOf(slides, loose), []);
});
