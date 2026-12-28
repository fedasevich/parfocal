import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewTaskDetail, SlideState, TaskStates } from "@parfocal/api-client";
import {
  everyoneSubmitted,
  kappaText,
  rangeText,
  shareText,
  standsOnFew,
  waitingOn,
} from "../src/screens/count-results/count-numbers.ts";
import { duplicatedDraft } from "../src/screens/new-task/duplicate.ts";
import {
  blockedLine,
  countSlideLine,
  type Draft,
  defaultCount,
  initialDraft,
  issues,
  restoreDraft,
  sendLabel,
  slidesInTask,
  stepNameFor,
  summary,
  type TaskData,
  withCountedSet,
  withKind,
} from "../src/screens/new-task/model.ts";
import { prefillApplied, prefilledDraft, taskPrefillOf } from "../src/screens/new-task/prefill.ts";
import { reviewerProgress, taskStatus } from "../src/screens/project/model.ts";
import { newTaskSearch } from "../src/search/route-searches.ts";

const preset = {
  scope: ["regions"],
  scopeOptions: { cells: 50, low: 0.6, roi: [], unsure: [] },
  decision: { kind: "certainty5", agreeFrom: 4, disagreeTo: 2 },
  display: { sets: {} },
  form: "default",
  blind: true,
  hide: false,
  start: "guided",
  split: "all",
};

const set = (id: string, slideSets: Record<string, string>, cellSlides: string[]) => ({
  id,
  key: "sam",
  label: id,
  short: id,
  detail: "",
  slideSets,
  cellSlides,
  objects: { regions: true, cells: cellSlides.length > 0, zones: false },
});

const data = {
  slides: [
    { id: "s1", name: "s1", folderName: null, sets: ["cam"] },
    { id: "s2", name: "s2", folderName: null, sets: ["cam", "sam"] },
    { id: "s3", name: "s3", folderName: null, sets: ["cam", "sam"] },
  ],
  groups: [{ key: "outside", title: "Outside any folder", sub: "", slideIds: ["s1", "s2", "s3"] }],
  resultSets: [
    set("cam", { s1: "c1", s2: "c2", s3: "c3" }, []),
    set("sam", { s2: "m2", s3: "m3" }, ["s2"]),
  ],
  rois: [{ key: "ROI1", name: "Hot spot" }],
  zones: [],
  people: [{ id: "A" }, { id: "B" }],
  names: { cam: "Review of Cam", sam: "Review of Sam" },
  templates: [{ id: "sn", name: "Sentinel", version: "v1", kind: "", retired: true, preset }],
  defaultTemplateId: "sn",
  forms: [{ key: "default", name: "Default", questions: [] }],
  today: "2026-12-01",
  defaults: { resultSetId: "cam", reviewerIds: ["A"], due: "2026-12-10", reminders: "none" },
} as unknown as TaskData;

const counting = (patch: Partial<Draft> = {}): Draft => ({
  ...withKind(initialDraft(data), data, "count"),
  ...patch,
});

test("picking the counting kind moves to a result set with cells and names the task after it", () => {
  const draft = counting();
  assert.equal(draft.resultSetId, "sam");
  assert.equal(draft.name, "Cell count of Sam");
  assert.deepEqual(draft.count, { way: "together", cutoff: 0.2, inside: [] });
  assert.equal(withKind(draft, data, "review").name, "Review of Sam");
});

test("counting picks only slides with finished cells and gives the others back to a review", () => {
  const draft = counting();
  assert.deepEqual(draft.slideIds, ["s2"]);
  assert.equal(countSlideLine(summary(draft, data)), "1 slide picked, all with cells to count.");
  assert.equal(blockedLine(2), " 2 slides without finished cells cannot be picked.");
  assert.equal(blockedLine(0), "");
  assert.equal(withKind(draft, data, "review").slideIds.length, 3);
  const touched = { ...draft, touched: { groups: true } };
  assert.deepEqual(withKind(touched, data, "review").slideIds, ["s2"]);
  assert.deepEqual(withCountedSet({ ...draft, slideIds: [] }, data, "sam").slideIds, ["s2"]);
});

test("a slide asked for by the address that has no finished cells stays and is named", () => {
  const prefill = taskPrefillOf({ kind: "count", slide: "s1" });
  assert.ok(prefill !== undefined);
  const draft = prefilledDraft(initialDraft(data), data, prefill);
  assert.deepEqual(draft.slideIds, ["s1"]);
  assert.equal(prefillApplied(draft, data, prefill), true);
});

test("a picked slide whose result has no finished cells is left out and said so", () => {
  const draft = counting({ slideIds: ["s1", "s2", "s3"] });
  assert.deepEqual(
    slidesInTask(draft, data).map((slide) => slide.id),
    ["s2"],
  );
  assert.equal(
    countSlideLine(summary(draft, data)),
    "3 slides picked, 1 with cells to count and 2 left out.",
  );
  const none = issues(counting({ slideIds: ["s1", "s3"] }), data);
  assert.deepEqual(
    none.map((issue) => [issue.field, issue.block]),
    [["rset", true]],
  );
});

test("a counting task needs no template, split or decision question", () => {
  const draft = counting({ split: "per", scope: { ...counting().scope, regions: false } });
  assert.deepEqual(issues(draft, data), []);
  assert.equal(summary(draft, data).split, "all");
  assert.equal(sendLabel(draft), "Create and notify 1 person");
  assert.equal(stepNameFor("count", "check"), "What to count");
  assert.equal(stepNameFor("review", "check"), "What to check");
});

test("a draft kept from before counting existed gets the usual count settings", () => {
  const { count: _count, ...old } = initialDraft(data);
  assert.deepEqual(restoreDraft(old, data).count, defaultCount);
});

test("the address fills in the kind, the slide and the result set", () => {
  const search = newTaskSearch.read({ kind: "count", slide: "s2", resultSet: "m2" });
  const prefill = taskPrefillOf(search);
  assert.ok(prefill !== undefined);
  const before = initialDraft(data);
  assert.equal(prefillApplied(before, data, prefill), false);
  const draft = prefilledDraft(before, data, prefill);
  assert.equal(draft.kind, "count");
  assert.deepEqual(draft.slideIds, ["s2"]);
  assert.equal(draft.resultSetId, "sam");
  assert.equal(draft.name, "Cell count of Sam");
  assert.equal(prefillApplied(draft, data, prefill), true);
});

test("whoever counts the slide they look at is the one person picked to begin with", () => {
  const prefill = taskPrefillOf({ kind: "count", slide: "s2", resultSet: "m2" });
  assert.ok(prefill !== undefined);
  const before = initialDraft(data);
  assert.deepEqual(prefilledDraft(before, data, prefill, "B").reviewers, ["B"]);
  assert.deepEqual(prefilledDraft(before, data, prefill, "stranger").reviewers, ["A"]);
  const chosen = { ...before, reviewers: ["A", "B"], touched: { ...before.touched, revs: true } };
  assert.deepEqual(prefilledDraft(chosen, data, prefill, "B").reviewers, ["A", "B"]);
});

test("the kind alone in the address keeps the slides that can be counted", () => {
  const prefill = taskPrefillOf({ kind: "count" });
  assert.ok(prefill !== undefined);
  const draft = prefilledDraft(initialDraft(data), data, prefill);
  assert.equal(draft.kind, "count");
  assert.deepEqual(draft.slideIds, ["s2"]);
  assert.equal(prefillApplied(draft, data, prefill), true);
});

test("a duplicate keeps the way of counting, the cutoff and the regions", () => {
  const task = {
    kind: "count",
    name: "Round 1",
    description: null,
    due_on: null,
    reminder_days: [],
    blinded: false,
    ai_hidden_first_read: false,
    start_mode: "viewer",
    study_template_id: null,
    decision: { style: "certainty" },
    scopes: [{ kind: "whole-slide" }],
    only_inside: ["Hot spot"],
    count: { way: "own", cutoff: 0.35, undefined: 0.03, started: true },
    slides: [{ slide_id: "s2", result_set_id: "m2", reviewer_ids: ["A", "B"] }],
  } as unknown as ReviewTaskDetail;
  const draft = duplicatedDraft(initialDraft(data), data, task, "Round 1 copy");
  assert.equal(draft.kind, "count");
  assert.deepEqual(draft.count, { way: "own", cutoff: 0.35, inside: ["ROI1"] });
  assert.equal(draft.resultSetId, "sam");
  assert.equal(draft.split, "all");
});

test("numbers read as shares with the range the undefined cells leave open", () => {
  assert.equal(shareText(0.1234), "12.3%");
  assert.equal(shareText(null), null);
  assert.equal(rangeText(0.12, 0.141), "12.0% to 14.1%");
  assert.equal(rangeText(0.12, 0.12), null);
  assert.equal(kappaText(0.856), "0.86");
  assert.equal(kappaText(1), "1.00");
  assert.equal(kappaText(0.997), "over 0.99");
  assert.equal(kappaText(null), null);
  assert.deepEqual([0, 1, 29, 30].map(standsOnFew), [false, true, true, false]);
});

test("a slide is open until each person on it has submitted", () => {
  const state = (dates: (string | null)[]) =>
    ({
      slide_id: "s1",
      reviewers: dates.map((submitted_at, at) => ({ user_id: `u${at}`, submitted_at })),
    }) as unknown as SlideState;
  assert.deepEqual(waitingOn(state(["2026-12-01", null])), ["u1"]);
  assert.equal(everyoneSubmitted(state(["2026-12-01", null])), false);
  assert.equal(everyoneSubmitted(state(["2026-12-01", "2026-12-02"])), true);
  assert.equal(everyoneSubmitted(state([])), false);
});

test("a counting task is counted, not ready to sign off, and shows everyone's progress", () => {
  const states = {
    whole: false,
    signed_off_at: null,
    slides: [
      {
        slide_id: "s1",
        reviewers: [
          { user_id: "A", state: "submitted" },
          { user_id: "B", state: "assigned" },
        ],
      },
    ],
  } as unknown as TaskStates;
  const progress = reviewerProgress(states, "A", "count");
  assert.deepEqual(
    progress.map((row) => [row.userId, row.done, row.counted]),
    [
      ["A", 1, true],
      ["B", 0, true],
    ],
  );
  assert.equal(taskStatus(states, progress, "count").label, "Counting");
  const none = progress.map((row) => ({ ...row, done: 0 }));
  assert.equal(taskStatus(states, none, "count").label, "Assigned");
  assert.equal(taskStatus(states, none, "count", true).label, "Counting");
  const done = progress.map((row) => ({ ...row, done: row.total }));
  assert.equal(taskStatus(states, done, "count").label, "Counted");
  assert.equal(taskStatus({ ...states, whole: true }, done, "review").label, "Ready to sign off");
});
