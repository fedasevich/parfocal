import assert from "node:assert/strict";
import { test } from "node:test";
import { initialDraft, type TaskData } from "../src/screens/new-task/model.ts";
import {
  prefillApplied,
  prefilledDraft,
  resultSetChoiceFor,
  taskPrefillOf,
} from "../src/screens/new-task/prefill.ts";
import { newTaskSearch } from "../src/search/route-searches.ts";
import { resultSetOnScreen } from "../src/viewer/result-set-state.ts";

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

const data = {
  slides: [
    { id: "a1", name: "a1", folderName: "C1", sets: ["cam"] },
    { id: "a2", name: "a2", folderName: "C1", sets: ["cam"] },
    { id: "t1", name: "t1", folderName: null, sets: ["sam"] },
  ],
  groups: [
    { key: "C1", title: "Case C1", sub: "", slideIds: ["a1", "a2"] },
    { key: "outside", title: "Outside any folder", sub: "", slideIds: ["t1"] },
  ],
  resultSets: [
    {
      id: "cam",
      key: "cam",
      label: "Camelyon",
      short: "Camelyon",
      detail: "",
      slideSets: { a1: "raw-cam-a1" },
      objects: { regions: true, cells: false, zones: false },
    },
    {
      id: "sam",
      key: "sam",
      label: "Sam",
      short: "Sam",
      detail: "",
      slideSets: {},
      objects: { regions: true, cells: true, zones: true },
    },
  ],
  names: { cam: "Review of Camelyon", sam: "Review of Sam" },
  templates: [{ id: "sn", name: "Sentinel", version: "v1", kind: "", retired: false, preset }],
  defaultTemplateId: "sn",
  forms: [{ key: "default", name: "Default", questions: [] }],
  defaults: { resultSetId: "sam", reviewerIds: [], due: "2026-12-01", reminders: "none" },
} as unknown as TaskData;

test("the slide becomes the only picked slide and the result set is filled in", () => {
  const draft = prefilledDraft(initialDraft(data), data, { slideIds: ["a1"], resultSetId: "cam" });
  assert.deepEqual(draft.slideIds, ["a1"]);
  assert.equal(draft.resultSetId, "cam");
  assert.equal(draft.name, "Review of Camelyon");
});

test("a raw result set id finds the grouped choice that holds it", () => {
  assert.equal(resultSetChoiceFor(data, "raw-cam-a1")?.id, "cam");
  assert.equal(resultSetChoiceFor(data, "nothing"), undefined);
  assert.equal(resultSetChoiceFor(data, undefined), undefined);
});

test("a name the person typed is kept", () => {
  const typed = { ...initialDraft(data), name: "My name", nameSet: true };
  const draft = prefilledDraft(typed, data, { slideIds: ["t1"], resultSetId: "sam" });
  assert.equal(draft.name, "My name");
  assert.equal(draft.resultSetId, "sam");
});

test("an unknown slide leaves the draft alone", () => {
  const before = initialDraft(data);
  assert.equal(prefilledDraft(before, data, { slideIds: ["zz"], resultSetId: "cam" }), before);
});

test("an unknown result set still picks the slide and keeps the default set", () => {
  const draft = prefilledDraft(initialDraft(data), data, { slideIds: ["a2"], resultSetId: "nope" });
  assert.deepEqual(draft.slideIds, ["a2"]);
  assert.equal(draft.resultSetId, "sam");
});

test("several slides in the prefill are all picked and the rest is left out", () => {
  const draft = prefilledDraft(initialDraft(data), data, {
    slideIds: ["a1", "t1", "a1", "nope"],
    resultSetId: undefined,
  });
  assert.deepEqual(draft.slideIds, ["a1", "t1"]);
  assert.equal(
    prefillApplied(draft, data, { slideIds: ["t1", "a1"], resultSetId: undefined }),
    true,
  );
  assert.equal(
    prefillApplied(initialDraft(data), data, { slideIds: ["a1"], resultSetId: undefined }),
    false,
  );
});

test("the result set on screen is the chosen one, else the first ready set with regions", () => {
  const sets = [
    { id: "r1", status: "importing" as const, region_count: 9 },
    { id: "r2", status: "ready" as const, region_count: 0 },
    { id: "r3", status: "ready" as const, region_count: 4 },
  ];
  assert.equal(resultSetOnScreen(sets, "r2"), "r2");
  assert.equal(resultSetOnScreen(sets, "r1"), "r3");
  assert.equal(resultSetOnScreen(sets, undefined), "r3");
  assert.equal(resultSetOnScreen([], undefined), undefined);
});

test("the result set on screen follows the Display toggles when exactly one set is shown", () => {
  const sets = [
    { id: "r1", status: "ready" as const, region_count: 4 },
    { id: "r2", status: "ready" as const, region_count: 0 },
    { id: "r3", status: "importing" as const, region_count: 0 },
  ];
  assert.equal(resultSetOnScreen(sets, undefined, ["r2"]), "r2");
  assert.equal(resultSetOnScreen(sets, undefined, ["r1", "r2"]), "r1");
  assert.equal(resultSetOnScreen(sets, undefined, []), "r1");
  assert.equal(resultSetOnScreen(sets, undefined, ["r3"]), "r1");
  assert.equal(resultSetOnScreen(sets, "r1", ["r2"]), "r1");
});

test("the search params make a prefill only when a slide is given", () => {
  assert.deepEqual(taskPrefillOf({ slide: "a1", resultSet: "cam" }), {
    slideIds: ["a1"],
    resultSetId: "cam",
  });
  assert.deepEqual(taskPrefillOf({ slide: "a1" }), { slideIds: ["a1"], resultSetId: undefined });
  assert.equal(taskPrefillOf({ resultSet: "cam" }), undefined);
  assert.equal(taskPrefillOf({ slides: [] }), undefined);
});

test("a slides list makes a prefill and keeps the single slide param working", () => {
  assert.deepEqual(taskPrefillOf({ slides: ["a1", "t1", "a1"] }), {
    slideIds: ["a1", "t1"],
    resultSetId: undefined,
  });
  assert.deepEqual(taskPrefillOf({ slides: ["a1"], slide: "a2", resultSet: "cam" }), {
    slideIds: ["a1", "a2"],
    resultSetId: "cam",
  });
  const parsed = newTaskSearch.read({ slides: ["a1", "a2"], slide: "t1" });
  assert.deepEqual(parsed.slides, ["a1", "a2"]);
  assert.equal(parsed.slide, "t1");
  assert.equal(newTaskSearch.read({ slides: "a1" }).slides, undefined);
});
