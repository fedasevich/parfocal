import assert from "node:assert/strict";
import { test } from "node:test";
import type { listDecisionsResponse, ReviewDecision, ReviewObject } from "@parfocal/api-client";
import { QueryClient } from "@tanstack/react-query";
import { nextEditOrder, undoesDecisionFirst } from "../src/annotations/edit-order.ts";
import {
  agreeWithTheAi,
  countOf,
  type ReviewStyle,
} from "../src/screens/review/decision-mapping.ts";
import {
  createDecisionQueue,
  type DecisionSender,
  shownDecision,
} from "../src/screens/review/decision-queue.ts";
import {
  createDecisionHistory,
  decisionHistoryLimit,
  draftOfDecision,
  undoWrites,
} from "../src/screens/review/decision-undo.ts";

const classes = [
  { id: "class-tumor", name: "Tumor", color: "#000000" },
  { id: "class-stroma", name: "Stroma", color: "#ffffff" },
];

const region = (object: string): ReviewObject => ({
  object,
  kind: "region",
  number: Number(object.slice(1)),
  class_name: "Tumor",
  score: 0.9,
  size_mm: null,
  other_class: null,
});

const decided = (
  object: string,
  value: ReviewDecision["value"],
  more: Partial<ReviewDecision> = {},
): ReviewDecision => ({
  ...shownDecision(
    object,
    region(object),
    undefined,
    agreeWithTheAi,
    value ?? "",
    countOf({ value }),
    { value },
  ),
  ...more,
});

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("the newest decision is taken back first, and each one once", () => {
  const history = createDecisionHistory();
  const first = history.record([{ object: "T1", before: null }]);
  const second = history.record([{ object: "T2", before: null }]);
  assert.equal(history.last(), second);
  assert.deepEqual(history.take(second), [{ object: "T2", before: null }]);
  assert.equal(history.take(second), null);
  assert.equal(history.last(), first);
});

test("taking back a decision drops what was done later on the same object only", () => {
  const history = createDecisionHistory();
  const before = decided("T1", "agree");
  const answer = history.record([{ object: "T1", before }]);
  const other = history.record([{ object: "T2", before: null }]);
  const reasons = history.record([{ object: "T1", before: decided("T1", "disagree") }]);
  assert.deepEqual(history.take(answer), [{ object: "T1", before }]);
  assert.equal(history.has(reasons), false);
  assert.equal(history.last(), other);
});

test("after another kind of change the keys leave older decisions alone and the notice still works", () => {
  const history = createDecisionHistory();
  const old = history.record([{ object: "T1", before: null }]);
  history.seal();
  assert.equal(history.last(), null);
  assert.equal(history.has(old), true);
  const next = history.record([{ object: "T2", before: null }]);
  assert.equal(history.last(), next);
  history.take(next);
  assert.equal(history.last(), null);
  assert.notEqual(history.take(old), null);
});

test("the history keeps a limited number of decisions", () => {
  const history = createDecisionHistory();
  const first = history.record([{ object: "T0", before: null }]);
  for (let at = 1; at <= decisionHistoryLimit; at += 1) {
    history.record([{ object: `T${at}`, before: null }]);
  }
  assert.equal(history.has(first), false);
});

test("the keys take back a decision only when nothing was drawn or edited after it", () => {
  const drawn = nextEditOrder();
  const decision = createDecisionHistory().record([{ object: "T1", before: null }]);
  const later = nextEditOrder();
  assert.equal(undoesDecisionFirst(decision, null, null), true);
  assert.equal(undoesDecisionFirst(decision, null, drawn), true);
  assert.equal(undoesDecisionFirst(decision, null, later), false);
  assert.equal(undoesDecisionFirst(decision, later, drawn), false);
  assert.equal(undoesDecisionFirst(null, null, null), false);
});

test("an earlier answer goes back with its reasons, class and note", () => {
  const before = decided("T1", "disagree", {
    reasons: ["wrong_class"],
    reason_class_id: "class-stroma",
    note: "Ask @[Jana](user-1)",
  });
  assert.deepEqual(draftOfDecision(before, agreeWithTheAi, classes, region("T1")), {
    value: "disagree",
    reasons: ["wrong_class"],
    reason_class_id: "class-stroma",
    note: "Ask @[Jana](user-1)",
  });
});

test("a blind answer goes back as the class that was picked", () => {
  const blind: ReviewStyle = { ...agreeWithTheAi, kind: "blind" };
  const before = decided("T1", "disagree", {
    style: "blind",
    answer: "class",
    answer_class_id: "class-gone",
  });
  const draft = draftOfDecision(before, blind, classes, region("T1"));
  assert.equal(draft.answer, "class");
  assert.equal(draft.answer_class_id, "class-gone");
  assert.equal(draft.value, undefined);
});

test("open objects are cleared together and decided ones are saved again", () => {
  const writes = undoWrites(
    [
      { object: "T1", before: null },
      { object: "T2", before: decided("T2", "unsure") },
      { object: "T3", before: null },
    ],
    agreeWithTheAi,
    classes,
    ["T1", "T2", "T3"].map(region),
  );
  assert.deepEqual(
    writes.map((write) => write.kind),
    ["clear-batch", "save"],
  );
});

for (const refused of [false, true]) {
  test(`undo while the save is on its way ends open when the save ${refused ? "fails" : "works"}`, async () => {
    const key = ["decisions"] as const;
    const client = new QueryClient();
    client.setQueryData<listDecisionsResponse>(key, {
      status: 200,
      data: [],
      headers: new Headers(),
    });
    const server = new Map<string, string>();
    const gate = Promise.withResolvers<void>();
    const sender: DecisionSender = {
      save: async (object, draft) => {
        await gate.promise;
        if (refused) throw new Error("refused");
        const value = draft.value ?? "agree";
        server.set(object, value);
        return decided(object, value);
      },
      clear: (object) => {
        server.delete(object);
        return Promise.resolve();
      },
    };
    const queue = createDecisionQueue(client, key, sender);
    const history = createDecisionHistory();
    const order = history.record([{ object: "T1", before: null }]);
    void queue.push({
      kind: "save",
      object: "T1",
      draft: { value: "disagree" },
      shown: decided("T1", "disagree"),
    });
    const items = history.take(order) ?? [];
    for (const write of undoWrites(items, agreeWithTheAi, classes, [region("T1")])) {
      void queue.push(write);
    }
    assert.deepEqual(client.getQueryData<listDecisionsResponse>(key)?.data, []);
    gate.resolve();
    await queue.whenDrained();
    await settle();
    assert.equal(server.size, 0);
    assert.deepEqual(client.getQueryData<listDecisionsResponse>(key)?.data, []);
    assert.equal(queue.status().failed, 0);
  });
}
