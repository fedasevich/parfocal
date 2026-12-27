import assert from "node:assert/strict";
import { test } from "node:test";
import {
  darkestShown,
  isGraded,
  rulesOf,
  withCutoff,
  withGrades,
} from "../src/viewer/stain/stain-rules.ts";

const usual = rulesOf({});

test("grading starts from the cutoff in use and goes back to it", () => {
  const graded = withGrades(withCutoff(usual, 0.3), true);
  assert.deepEqual(graded.cutoffs, [0.3, 0.5, 0.7]);
  assert.equal(graded.undefined, 0);
  assert.ok(isGraded(graded));
  const back = withGrades(graded, false);
  assert.deepEqual(back.cutoffs, [0.3]);
  assert.equal(back.undefined, usual.undefined);
});

test("grading from the darkest cutoff still leaves room for three steps", () => {
  const { cutoffs } = withGrades(withCutoff(usual, darkestShown), true);
  assert.deepEqual(cutoffs, [1.18, 1.19, 1.2]);
});

test("a cutoff stops at its neighbours", () => {
  const graded = withGrades(usual, true);
  assert.deepEqual(withCutoff(graded, 0.9, 1).cutoffs, [0.2, 0.59, 0.6]);
  assert.deepEqual(withCutoff(graded, 0, 1).cutoffs, [0.2, 0.21, 0.6]);
  assert.deepEqual(withCutoff(graded, 5, 2).cutoffs, [0.2, 0.4, darkestShown]);
});
