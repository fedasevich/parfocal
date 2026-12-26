import assert from "node:assert/strict";
import { test } from "node:test";
import type { MyTask } from "@parfocal/api-client";
import { scopeText } from "../src/screens/my-work/to-review-rows.ts";
import { type Draft, nameForKind } from "../src/screens/new-task/model.ts";
import { joiningPeople, scopeFields } from "../src/screens/new-task/task-scope.ts";
import { formatBytes } from "../src/upload/entries.ts";

const draftWith = (on: Partial<Draft["scope"]>) =>
  ({
    scope: { regions: false, cells: false, low: false, roi: false, unsure: false, ...on },
    scopeOptions: { cells: 50, low: 0.6, roi: [], unsure: [] },
  }) as unknown as Draft;

const rois = [
  { key: "R1", name: "Tumor bed" },
  { key: "R2", name: "ROI 2" },
];

test("every kind of object a researcher picks reaches the task", () => {
  assert.deepEqual(scopeFields(draftWith({ regions: true, cells: true, low: true }), { rois }), {
    scope: { kind: "all-regions" },
    extra_scopes: [
      { kind: "random-cells", count: 50 },
      { kind: "cells-below-score", score: 0.6 },
    ],
    only_inside: null,
  });
  assert.deepEqual(scopeFields(draftWith({ cells: true }), { rois }), {
    scope: { kind: "random-cells", count: 50 },
    extra_scopes: [],
    only_inside: null,
  });
});

test("the picked regions of interest and unsure zones reach the task", () => {
  const draft = draftWith({ regions: true, roi: true, unsure: true });
  draft.scopeOptions = { ...draft.scopeOptions, roi: ["R1", "R9"], unsure: ["Z2", "Z14"] };
  assert.deepEqual(scopeFields(draft, { rois }), {
    scope: { kind: "all-regions" },
    extra_scopes: [{ kind: "unsure-zones", zones: [2, 14] }],
    only_inside: ["Tumor bed"],
  });
});

test("My work names every kind of object of a task", () => {
  const task = { scopes: ["all-regions", "random-cells"] } as unknown as MyTask;
  assert.equal(scopeText(task), "Tumor regions: all, A random sample of cells");
});

test("only picked people who do not review in the project yet join it", () => {
  const people = [
    { id: "a", joins: true },
    { id: "b", joins: false },
    { id: "c", joins: true },
  ] as unknown as Parameters<typeof joiningPeople>[1]["people"];
  assert.deepEqual(
    joiningPeople(["a", "b"], { people }).map((person) => person.id),
    ["a"],
  );
});

test("the suggested name follows the kind of task", () => {
  assert.equal(nameForKind("Review of CSV import", "annotate"), "Annotation of CSV import");
  assert.equal(nameForKind("Annotation of CSV import", "review"), "Review of CSV import");
  assert.equal(nameForKind("Round 2", "annotate"), "Round 2");
});

test("nothing to upload is 0 KB", () => {
  assert.equal(formatBytes(0), "0 KB");
  assert.equal(formatBytes(1), "1 KB");
});
