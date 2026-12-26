import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewObject } from "@parfocal/api-client";
import { donePercent, ringArcs } from "@parfocal/ui/lib/decision-split";
import { withoutClaim } from "../src/screens/review/decision-mapping.ts";
import {
  addToSplit,
  answerCount,
  asksAboutClaim,
  cardText,
  countOf,
  emptySplit,
  showsClaim,
  takesReasons,
  toReviewStyle,
} from "../src/screens/review/decision-style.ts";

const classes = [
  { id: "c1", name: "Tumor", color: "#f00" },
  { id: "c2", name: "Stroma", color: "#0f0" },
];
const region = {
  object: "T5",
  kind: "region",
  number: 5,
  class_name: "Tumor",
  score: 0.9,
  size_mm: 1,
  other_class: "Stroma",
  probabilities: [],
} as unknown as ReviewObject;
const blind = toReviewStyle({ style: "blind" });
const yesNo = toReviewStyle({ style: "yes-no" });

test("an answer in a task that hides the claim is only answered, whatever the AI said", () => {
  for (const raw of ["Tumor", "Stroma"]) {
    assert.equal(answerCount(blind, classes, region, raw), "answered");
  }
  assert.equal(answerCount(yesNo, classes, region, "yes"), "answered");
  assert.equal(answerCount(yesNo, classes, region, "no"), "answered");
  assert.equal(answerCount(blind, classes, region, "unsure"), "unsure");
  assert.equal(countOf({ value: null }), "answered");
});

test("after the submit the same answers agree or disagree", () => {
  const shown = { ...blind, claimHidden: false };
  assert.equal(answerCount(shown, classes, region, "Tumor"), "agree");
  assert.equal(answerCount(shown, classes, region, "Stroma"), "disagree");
  assert.equal(cardText(shown, region, "number").claim?.className, "Tumor");
  assert.equal(cardText(shown, region, "number").hiddenNote, null);
  assert.equal(asksAboutClaim(shown), false);
});

test("the card names neither the class nor the score while they are hidden", () => {
  const styles = [blind, yesNo, { ...toReviewStyle({ style: "certainty" }), claimHidden: true }];
  for (const style of styles) {
    const text = cardText(style, withoutClaim(region), "number");
    assert.equal(showsClaim(style), false);
    assert.equal(text.claim, null);
    assert.ok(text.hiddenNote);
    assert.doesNotMatch(JSON.stringify(text), /stroma|0\.9/i);
  }
});

test("No takes reasons, and a class picked blind takes none", () => {
  assert.equal(takesReasons("answered", "no"), true);
  assert.equal(takesReasons("answered", "yes"), false);
  assert.equal(takesReasons("answered", "class"), false);
  assert.equal(takesReasons("disagree", undefined), true);
});

test("the ring counts answered objects as done", () => {
  const split = emptySplit({ claimHidden: true });
  addToSplit(split, "answered");
  addToSplit(split, "unsure");
  addToSplit(split, undefined);
  addToSplit(split, undefined);
  assert.deepEqual(split, { agree: 0, disagree: 0, unsure: 1, open: 2, answered: 1 });
  assert.equal(donePercent(split), 50);
  assert.deepEqual(
    ringArcs(split, 100).map((arc) => arc.decision),
    ["answered", "unsure", "open"],
  );
  assert.equal("answered" in emptySplit({ claimHidden: false }), false);
});
