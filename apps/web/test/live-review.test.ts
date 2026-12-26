import assert from "node:assert/strict";
import { test } from "node:test";
import { agreeWithTheAi } from "../src/screens/review/decision-mapping.ts";
import type { ReviewSession } from "../src/screens/review/review-data.ts";
import { liveReview, submitReason } from "../src/viewer/live-review.ts";

test("Submit has no reason to wait when no object is open", () => {
  assert.equal(submitReason([]), undefined);
});

test("one open object is named", () => {
  assert.equal(submitReason(["T3"]), "T3 is still open.");
});

test("several open objects are counted", () => {
  const objects = ["T1", "T2", "T3", "T4", "T5", "C1", "C2"];
  assert.equal(submitReason(objects), "7 objects are still open.");
});

const session = (over: Partial<ReviewSession>): ReviewSession =>
  ({
    ready: true,
    decisionsReady: true,
    order: "ready",
    slideName: "A1 · H&E",
    objects: [{ object: "T1" }, { object: "T2" }, { object: "T3" }],
    added: [{ object: "T6⁺", note: null }],
    decisions: new Map([
      ["T1", { value: "agree" }],
      ["T2", { value: "unsure" }],
    ]),
    task: undefined,
    style: agreeWithTheAi,
    opinion: {
      questions: [
        { key: "quality", label: "Quality", kind: "scale", required: true },
        { key: "note", label: "Note", kind: "text", required: false },
      ],
      answers: { quality: null },
    },
    ...over,
  }) as unknown as ReviewSession;

test("the top bar counts objects and keeps added ones apart", () => {
  const review = liveReview(session({}));
  assert.deepEqual(review?.split, {
    agree: 1,
    disagree: 0,
    unsure: 1,
    open: 1,
    decided: 2,
    total: 3,
  });
  assert.deepEqual(review?.added, ["T6⁺"]);
  assert.equal(review?.slideName, "A1 · H&E");
  assert.equal(review?.submitReason, "T3 is still open.");
});

test("Submit enables once every object is decided even before opinion questions are answered", () => {
  const decisions = new Map(["T1", "T2", "T3"].map((object) => [object, { value: "agree" }]));
  const review = liveReview(session({ decisions } as unknown as Partial<ReviewSession>));
  assert.equal(review?.submitReason, undefined);
  assert.equal(review?.split.open, 0);
});

test("nothing is counted before the slide's objects, decisions and order have settled", () => {
  assert.equal(liveReview(session({ ready: false })), undefined);
  assert.equal(liveReview(session({ decisionsReady: false })), undefined);
  assert.equal(liveReview(session({ order: "preparing" })), undefined);
  assert.equal(liveReview(session({ order: "failed" })), undefined);
});
