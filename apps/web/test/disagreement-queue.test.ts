import assert from "node:assert/strict";
import { test } from "node:test";
import type { QueueRow } from "@parfocal/api-client";
import {
  letterOutlines,
  reviewerOutlines,
  settledHex,
  settledStageOutline,
} from "../src/screens/disagreements/reviewer-outlines.ts";
import {
  adjudicatorWhy,
  allClosed,
  canSend,
  countOf,
  drawerOf,
  drawnText,
  filterCounts,
  filterRows,
  isClosed,
  nextOpen,
  rowTag,
  styledText,
  styledWord,
  tagOf,
} from "../src/screens/disagreements/text.ts";
import { toReviewStyle } from "../src/screens/review/decision-mapping.ts";

const names: Record<string, string> = {
  u1: "Lukas Marek",
  u2: "Simona Markova",
  u3: "Anna Kopecka",
};
const nameOf = (id: string | null | undefined) => (id ? names[id] : undefined);

const row = (key: string, patch: Partial<QueueRow> = {}): QueueRow => ({
  key,
  slide_id: "s1",
  slide_label: "A1",
  object: key,
  kind: "region",
  ai: { class_name: "Tumor", score: 0.9 },
  size_mm: 2,
  tag: "differ",
  answers: [
    { user_id: "u1", raw: "agree", reason: null, note: null },
    { user_id: "u2", raw: "disagree", reason: null, note: null },
  ],
  state: "open",
  decision: null,
  adjudicator: null,
  edited: null,
  ...patch,
});

const decision = (raw: string) => ({
  raw,
  note: null,
  by_user_id: "u3",
  at: "2026-11-04T10:00:00Z",
});

const rows = [
  row("T2"),
  row("T4", { tag: "second" }),
  row("T5", { tag: "bothai" }),
  row("T6", { tag: "bothai" }),
];

const classes = [
  { id: "c1", name: "Tumor", color: "#f87171" },
  { id: "c2", name: "Stroma", color: "#6ee7b7" },
];

const certaintyCounts = ["disagree", "disagree", "unsure", "agree", "agree"] as const;

test("each filter lists its rows and second look rows count as reviewers differ", () => {
  assert.deepEqual(filterCounts(rows), { all: 4, rev: 2, ai: 2 });
  assert.deepEqual(
    filterRows(rows, "all").map((item) => item.key),
    ["T2", "T4", "T5", "T6"],
  );
  assert.deepEqual(
    filterRows(rows, "rev").map((item) => item.key),
    ["T2", "T4"],
  );
  assert.deepEqual(
    filterRows(rows, "ai").map((item) => item.key),
    ["T5", "T6"],
  );
});

test("a decision reads in the words of each decision style and counts as agree, disagree or unsure", () => {
  const agree = toReviewStyle({ style: "agree" });
  const yesno = toReviewStyle({ style: "yes-no", question: "Is this tumor?" });
  const certainty = toReviewStyle({ style: "certainty", counts_as: [...certaintyCounts] });
  const blind = toReviewStyle({ style: "blind" });
  const word = (style: typeof agree, raw: string) => styledWord(style, raw, classes, "Tumor");
  assert.equal(word(agree, "disagree"), "Disagree");
  assert.equal(word(yesno, "yes"), "Yes");
  assert.equal(word(certainty, "4"), "4 · Probably");
  assert.equal(word(blind, "Stroma"), "Stroma");
  assert.equal(word(blind, "unsure"), "Not sure");
  assert.equal(countOf(agree, "disagree", "Tumor"), "disagree");
  assert.equal(countOf(yesno, "yes", "Tumor"), "agree");
  assert.equal(countOf(yesno, "no", "Tumor"), "disagree");
  assert.equal(countOf(certainty, "3", "Tumor"), "unsure");
  assert.equal(countOf(certainty, "5", "Tumor"), "agree");
  assert.equal(countOf(blind, "Tumor", "Tumor"), "agree");
  assert.equal(countOf(blind, "Stroma", "Tumor"), "disagree");
  assert.equal(
    styledText(agree, { raw: "unsure", reason: "Need a second look" }, classes, "Tumor"),
    "Not sure · second look",
  );
});

test("a decided row reads in the task style and the queue moves to the next open row", () => {
  const style = toReviewStyle({ style: "certainty", counts_as: [...certaintyCounts] });
  const decided = row("T2", { state: "decided", decision: decision("2") });
  assert.deepEqual(rowTag(decided, nameOf, { style, classes }), {
    label: "2 · Probably not",
    tone: "bad",
  });
  const list = [decided, ...rows.slice(1)];
  assert.equal(nextOpen(list, decided)?.key, "T4");
  const allLeft = list.map((item) => ({ ...item, state: "left-open" as const }));
  assert.equal(nextOpen(allLeft, allLeft[0] as QueueRow), undefined);
});

test("a row left open is closed, shows its tag and cannot go to an adjudicator", () => {
  const style = toReviewStyle(undefined);
  const left = row("T4", { state: "left-open" });
  assert.equal(isClosed(left), true);
  assert.equal(canSend(left), false);
  assert.equal(rowTag(left, nameOf, { style, classes }).label, "left open");
});

test("only open and declined rows can be selected for an adjudicator", () => {
  assert.equal(canSend(row("a")), true);
  assert.equal(canSend(row("b", { state: "decided", decision: decision("agree") })), false);
  assert.equal(canSend(row("c", { state: "with-adjudicator" })), false);
  assert.equal(canSend(row("d", { state: "declined" })), true);
});

test("go to sign-off is primary only when every row is decided, left open or with the adjudicator", () => {
  const closed = [
    row("a", { state: "decided", decision: decision("agree") }),
    row("b", { state: "left-open" }),
    row("c", { state: "with-adjudicator", adjudicator: { user_id: "u3", note: null } }),
  ];
  assert.equal(allClosed(closed), true);
  assert.equal(allClosed([...closed, row("d")]), false);
  assert.equal(allClosed([...closed, row("e", { state: "declined" })]), false);
  assert.equal(allClosed([]), false);
});

test("declined and edited rows carry their own tags", () => {
  const style = toReviewStyle(undefined);
  const declined = row("T4", {
    state: "declined",
    adjudicator: { user_id: "u3", note: "Not my area" },
  });
  assert.deepEqual(rowTag(declined, nameOf, { style, classes }), {
    label: "declined by Anna Kopecka",
    tone: "warn",
  });
  const edited = row("T2", { edited: { by_user_id: "u1", on: "2026-11-03" } });
  assert.deepEqual(rowTag(edited, nameOf, { style, classes }), {
    label: "edited after decisions",
    tone: "warn",
  });
});

test("a task with one reviewer says the reviewer vs AI and two reviewers say both", () => {
  const style = toReviewStyle(undefined);
  const lone = row("T5", {
    tag: "bothai",
    answers: [{ user_id: "u1", raw: "disagree", reason: null, note: null }],
  });
  assert.equal(rowTag(lone, nameOf, { style, classes, reviewers: 1 }).label, "the reviewer vs AI");
  assert.equal(rowTag(lone, nameOf, { style, classes, reviewers: 2 }).label, "both vs AI");
  assert.equal(rowTag(lone, nameOf, { style, classes }).label, "both vs AI");
  assert.equal(tagOf("differ", 1), "reviewers differ");
});

test("a drawn row names its drawer and tool instead of the AI", () => {
  const style = toReviewStyle(undefined);
  const drawn = row("T5", {
    tag: "bothai",
    drawn: true,
    drawn_by_user_id: "u9",
    tool: "smart-select",
    answers: [{ user_id: "u1", raw: "disagree", reason: null, note: null }],
  });
  const names = (id: string | null | undefined) => (id === "u9" ? "Lucie" : undefined);
  assert.equal(
    rowTag(drawn, names, { style, classes, reviewers: 1 }).label,
    "the reviewer vs Lucie",
  );
  assert.equal(rowTag(drawn, names, { style, classes, reviewers: 2 }).label, "both vs Lucie");
  assert.equal(drawnText(drawn, names), "Drawn by Lucie with Smart select");
  assert.equal(drawnText({ drawn_by_user_id: null, tool: null }, names), "Drawn by a person");
  assert.equal(drawerOf({ drawn_by_user_id: null }, names), "the drawer");
  const agree = { raw: "agree" as const, reason: null };
  const disagree = { raw: "disagree" as const, reason: null };
  assert.equal(
    adjudicatorWhy(agree, disagree),
    "One reviewer agrees with the AI, the other disagrees with the AI",
  );
  assert.equal(
    adjudicatorWhy(agree, disagree, "drawn"),
    "One reviewer agrees with the drawn outline, the other disagrees with the drawn outline",
  );
  assert.equal(
    adjudicatorWhy(disagree, disagree, "drawn"),
    "Both reviewers disagree with the drawn outline",
  );
});

test("an outline row says outline differs and gives each reviewer's outline its own colour", () => {
  const style = toReviewStyle(undefined);
  const square = [0, 0, 10, 0, 10, 10, 0, 10];
  const outlined = row("T7", {
    tag: "outline",
    outline_differs: true,
    outline_overlap: 0.25,
    outlines: [
      { user_id: "u2", outline: square },
      { user_id: "u1", outline: square.map((value) => value + 5) },
      { user_id: "u3", outline: [0, 0] },
    ],
  });
  assert.deepEqual(rowTag(outlined, nameOf, { style, classes }), {
    label: "outline differs",
    tone: "neutral",
  });
  assert.equal(filterCounts([outlined]).rev, 1);
  const drawn = reviewerOutlines(outlined);
  assert.deepEqual(
    drawn.map((entry) => [entry.id, entry.userId]),
    [
      ["T7:u1", "u1"],
      ["T7:u2", "u2"],
    ],
  );
  assert.notEqual(drawn[0]?.hex, drawn[1]?.hex);
  assert.deepEqual(reviewerOutlines(row("T8")), []);
});

test("the settled outline draws in white after the reviewers' outlines", () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10];
  const outlined = row("T7", {
    outlines: [
      { user_id: "u1", outline: square },
      { user_id: "u2", outline: square.map((value) => value + 5) },
    ],
  });
  const drawn = reviewerOutlines(outlined);
  assert.equal(settledStageOutline(drawn, "T7", undefined).length, 2);
  assert.equal(settledStageOutline(drawn, "T7", { outline: [0, 0] }).length, 2);
  const settled = settledStageOutline(drawn, "T7", { outline: square }).at(-1);
  assert.deepEqual([settled?.id, settled?.hex], ["T7:settled", settledHex]);
  const parts = settledStageOutline([], "T7", { outline: square, parts: [square, square] });
  assert.deepEqual(
    parts.map((part) => part.id),
    ["T7:settled:0", "T7:settled:1"],
  );
});

test("the adjudicator's outlines carry letters only, in letter order", () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10];
  const drawn = letterOutlines({
    key: "A1:T5",
    slide_id: "s1",
    slide_label: "A1",
    object: "T5",
    kind: "region",
    ai: { class_name: "Tumor", score: 0.5 },
    size_mm: null,
    reviewers: [
      { reviewer: "A", raw: "agree", reason: null, note: null },
      { reviewer: "B", raw: "disagree", reason: null, note: null },
    ],
    decision: null,
    decision_note: null,
    outlines: [
      { reviewer: "B", outline: square },
      { reviewer: "A", outline: square },
    ],
  });
  assert.deepEqual(
    drawn.map((entry) => [entry.id, entry.letter]),
    [
      ["T5:A", "A"],
      ["T5:B", "B"],
    ],
  );
  assert.deepEqual(letterOutlines(undefined), []);
});
