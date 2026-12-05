import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isFiltering,
  matchesFilters,
  noFilters,
  noMatchOf,
  resultSetChoices,
} from "../src/screens/project/slide-filter-model.ts";

const base = {
  label: "A1",
  file: "tumor_090.tif",
  stain: "H&E",
  folder_name: "S26-04769",
  result_sets: [{ id: "rs1", name: "HoVer-Net 2.1" }],
  reviews: [{ state: "submitted" }],
};
const second = {
  ...base,
  label: "A2",
  file: "tumor_091.tif",
  result_sets: [{ id: "rs2", name: "HoVer-Net 2.1" }],
};
const bare = { ...base, label: "B2", file: "node_12.svs", result_sets: [], reviews: [] };
const open = { ...base, label: "C3", reviews: [{ state: "in-review" }] };

test("no filters keep every slide", () => {
  assert.equal(isFiltering(noFilters), false);
  assert.ok([base, bare, open].every((slide) => matchesFilters(slide, noFilters)));
});

test("the search matches slide, file, stain and case, ignoring case", () => {
  assert.ok(matchesFilters(base, { ...noFilters, query: "TUMOR" }));
  assert.ok(matchesFilters(base, { ...noFilters, query: "s26-047" }));
  assert.ok(matchesFilters(base, { ...noFilters, query: "h&e" }));
  assert.ok(!matchesFilters(bare, { ...noFilters, query: "tumor" }));
});

test("resultSetChoices lists each result set name once with all matching ids", () => {
  const choices = resultSetChoices(
    [
      { id: "rs1", name: "HoVer-Net", model_version: "2.1" },
      { id: "rs2", name: "HoVer-Net", model_version: "2.1" },
      { id: "rs3", name: "CAMELYON", model_version: "1.0" },
    ],
    (set) => `${set.name} ${set.model_version}`,
  );
  assert.deepEqual(choices, [
    { name: "HoVer-Net 2.1", ids: ["rs1", "rs2"] },
    { name: "CAMELYON 1.0", ids: ["rs3"] },
  ]);
});

test("the result set filter keeps every slide that carries a set with that name", () => {
  const filters = { ...noFilters, resultSet: "HoVer-Net 2.1" };
  const ids = new Set(["rs1", "rs2"]);
  assert.ok(matchesFilters(base, filters, ids));
  assert.ok(matchesFilters(second, filters, ids));
  assert.ok(!matchesFilters(bare, filters, ids));
});

test("needs review keeps slides with a review not yet submitted", () => {
  const filters = { ...noFilters, needsReview: true };
  assert.ok(matchesFilters(open, filters));
  assert.ok(!matchesFilters(base, filters));
  assert.ok(!matchesFilters(bare, filters));
});

test("no results keeps slides without a result set", () => {
  const filters = { ...noFilters, noResults: true };
  assert.ok(matchesFilters(bare, filters));
  assert.ok(!matchesFilters(base, filters));
});

test("one filter with no match names that filter and several filters share one message", () => {
  assert.deepEqual(noMatchOf({ ...noFilters, needsReview: true }), {
    kind: "needs-review",
  });
  assert.deepEqual(noMatchOf({ ...noFilters, noResults: true }), { kind: "no-results" });
  assert.deepEqual(noMatchOf({ ...noFilters, query: "  zz " }), {
    kind: "query",
    query: "zz",
  });
  assert.deepEqual(noMatchOf({ ...noFilters, resultSet: "HoVer-Net 2.1" }), {
    kind: "result-set",
    name: "HoVer-Net 2.1",
  });
  assert.deepEqual(noMatchOf({ ...noFilters, needsReview: true, noResults: true }), {
    kind: "several",
  });
});
