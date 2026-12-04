import assert from "node:assert/strict";
import { test } from "node:test";
import {
  folderNameIssue,
  folderNameMax,
  looseSlideIssues,
  slideCountBucket,
} from "../src/screens/project/folder-actions-model.ts";

test("folderNameIssue checks empty, tilde, length and clashes with other folders", () => {
  assert.equal(folderNameIssue("", ["Batch 2"], "Batch 1"), "empty");
  assert.equal(folderNameIssue("   ", ["Batch 2"], "Batch 1"), "empty");
  assert.equal(folderNameIssue(" ~ ", ["Batch 2"], "Batch 1"), "tilde");
  assert.equal(folderNameIssue("x".repeat(folderNameMax + 1), [], "Batch 1"), "too-long");
  assert.equal(folderNameIssue("Batch 2", ["Batch 2"], "Batch 1"), "taken");
  assert.equal(folderNameIssue("Batch 1", ["Batch 1", "Batch 2"], "Batch 1"), null);
  assert.equal(folderNameIssue("Batch 3", ["Batch 2"], "Batch 1"), null);
});

test("slideCountBucket distinguishes zero, one and many slides", () => {
  assert.equal(slideCountBucket(0), "none");
  assert.equal(slideCountBucket(1), "one");
  assert.equal(slideCountBucket(2), "many");
  assert.equal(slideCountBucket(9), "many");
});

test("looseSlideIssues checks empty label, taken label among loose slides and empty stain", () => {
  assert.deepEqual(
    looseSlideIssues({ id: "s1", label: "tumor_031", stain: "H&E" }, ["tumor_044"]),
    [],
  );
  assert.deepEqual(
    looseSlideIssues({ id: "s1", label: " tumor_044 ", stain: "PAS" }, ["tumor_044"]),
    ["label-taken"],
  );
  assert.deepEqual(looseSlideIssues({ id: "s1", label: "   ", stain: "" }, ["tumor_044"]), [
    "label-empty",
    "stain-empty",
  ]);
});
