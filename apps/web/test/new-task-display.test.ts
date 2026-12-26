import assert from "node:assert/strict";
import { test } from "node:test";
import type { Draft, TaskData } from "../src/screens/new-task/model.ts";
import { taskDisplayOf } from "../src/screens/new-task/task-display.ts";

const display = {
  draw: "outline",
  width: 2,
  opacity: 100,
  colorBy: "class",
  ids: true,
  conf: "number",
  heat: 0,
  cutoff: 0.4,
  sets: { sam: false, cam: false, rev: true },
  order: "ai",
  zoom: "fit",
  auto: true,
  buttons: "right",
};

const data = {
  templates: [{ id: "t", preset: { display } }],
  resultSets: [
    { id: "main", key: "cam", slideSets: { s1: "main-1" } },
    { id: "other", key: "sam", slideSets: { s1: "other-1" } },
  ],
} as unknown as TaskData;

const draftWith = (change: object, locks: object = {}) =>
  ({
    templateId: "t",
    resultSetId: "main",
    display: { ...display, ...change },
    locks,
  }) as unknown as Draft;

test("an untouched display is left to the template", () => {
  assert.equal(taskDisplayOf(draftWith({}), data, ["s1"]), undefined);
});

test("changed defaults reach the task in the words of the API", () => {
  const sent = taskDisplayOf(
    draftWith({
      order: "leastsure",
      buttons: "bottom",
      conf: "color",
      sets: { sam: true, cam: false, rev: false },
    }),
    data,
    ["s1", "s2"],
  );
  assert.equal(sent?.defaults?.order, "least-sure-first");
  assert.equal(sent?.defaults?.buttons, "under-slide");
  assert.equal(sent?.defaults?.confidence, "colour");
  assert.equal(sent?.defaults?.width, 2);
  assert.deepEqual(sent?.defaults?.other_sets, {
    reviewed_layer: false,
    result_set_ids: ["other-1"],
  });
});

test("a lock travels with its reason", () => {
  const sent = taskDisplayOf(draftWith({}, { cutoff: " Same for all ", order: "Fair" }), data, []);
  assert.deepEqual(sent?.locks, { "score-cutoff": "Same for all", order: "Fair" });
});

test("a locked slide light goes to the task with its brightness, contrast and reason", () => {
  const draft = {
    ...draftWith({}, { light: " The same look for everyone " }),
    light: { brightness: 90, contrast: 120 },
  };
  const sent = taskDisplayOf(draft, data, ["s1"]);
  assert.deepEqual(sent?.slide_look, {
    brightness: 90,
    contrast: 120,
    reason: "The same look for everyone",
  });
  assert.deepEqual(sent?.locks, {});
});
