import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cellsOfChosenSets } from "../src/screens/annotate-task/chosen-cells.ts";

const slides = [
  { id: "s1", results: [{ id: "a1" }, { id: "b1" }] },
  { id: "s2", results: [{ id: "a2" }] },
  { id: "s3", results: [] },
];

const sets = [
  { id: "a1", slide_id: "s1", cell_count: 100 },
  { id: "b1", slide_id: "s1", cell_count: 900 },
  { id: "a2", slide_id: "s2", cell_count: 40 },
];

describe("cells of the chosen result sets", () => {
  test("counts only the first set of each picked slide", () => {
    assert.equal(cellsOfChosenSets(slides, sets, ["s1", "s2"]), 140);
  });

  test("ignores slides that were not picked and slides without a set", () => {
    assert.equal(cellsOfChosenSets(slides, sets, ["s2", "s3"]), 40);
    assert.equal(cellsOfChosenSets(slides, sets, []), 0);
  });
});
