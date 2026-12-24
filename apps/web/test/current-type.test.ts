import assert from "node:assert/strict";
import { test } from "node:test";
import { answeredType, currentType, typeColour } from "../src/screens/review/current-type.ts";

const classes = [
  { id: "c1", name: "Tumor", color: "#f87171" },
  { id: "c2", name: "Stroma", color: "#6ee7b7" },
  { id: "c3", name: "Immune", color: "#c084fc" },
  { id: "c4", name: "Other", color: "#fbbf24" },
];
const cell = { class_name: "Tumor" };
const decided = (classId: string | null, at: string) => ({
  reasons: [classId === null ? ("not_a_cell" as const) : ("wrong_class" as const)],
  reason_class_id: classId,
  updated_at: at,
});

test("the AI's type stands until the reviewer names another", () => {
  assert.equal(currentType(cell, classes, undefined), "Tumor");
  assert.equal(currentType(cell, classes, decided(null, "2026-12-01T10:00:00Z")), "Tumor");
  assert.equal(currentType(cell, classes, decided("c4", "2026-12-01T10:00:00Z")), "Other");
  assert.equal(currentType(cell, classes, decided("gone", "2026-12-01T10:00:00Z")), "Tumor");
});

test("the later of a decision and a type fix wins", () => {
  const fix = { classId: "c2", at: "2026-12-01T11:00:00Z" };
  assert.equal(currentType(cell, classes, undefined, fix), "Stroma");
  assert.equal(currentType(cell, classes, decided("c3", "2026-12-01T10:00:00Z"), fix), "Stroma");
  assert.equal(currentType(cell, classes, decided("c3", "2026-12-01T12:00:00Z"), fix), "Immune");
  assert.equal(
    currentType(cell, classes, decided("c3", "2026-12-01T10:00:00Z"), { ...fix, classId: null }),
    "Immune",
  );
});

test("an answer not saved yet reads its type from its reason", () => {
  assert.equal(answeredType(cell, classes, { reasons: ["It is an immune cell"] }), "Immune");
  assert.equal(answeredType(cell, classes, { reasons: ["Not a cell"] }), "Tumor");
  assert.equal(answeredType(cell, classes, undefined), "Tumor");
});

test("the colour is the project's, or the safe palette's when that is chosen", () => {
  assert.equal(typeColour("Immune", classes, "standard"), "#c084fc");
  assert.notEqual(typeColour("Immune", classes, "safe"), "#c084fc");
});
