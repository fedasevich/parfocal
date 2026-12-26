import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewTaskDetail } from "@parfocal/api-client";
import { duplicatedDraft } from "../src/screens/new-task/duplicate.ts";
import {
  initialDraft,
  perSlideOn,
  slidesInTask,
  type TaskData,
} from "../src/screens/new-task/model.ts";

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
    { id: "s1", name: "s1", folderName: null, sets: ["cam"] },
    { id: "s2", name: "s2", folderName: null, sets: ["cam", "sam"] },
    { id: "s3", name: "s3", folderName: null, sets: ["cam", "sam"] },
  ],
  groups: [{ key: "outside", title: "Outside any folder", sub: "", slideIds: ["s1", "s2", "s3"] }],
  resultSets: [
    {
      id: "cam",
      key: "cam",
      label: "Camelyon",
      short: "Camelyon",
      detail: "",
      slideSets: { s1: "c1", s2: "c2", s3: "c3" },
      objects: { regions: true, cells: false, zones: false },
    },
    {
      id: "sam",
      key: "sam",
      label: "Sam",
      short: "Sam",
      detail: "",
      slideSets: { s2: "m2", s3: "m3" },
      objects: { regions: true, cells: true, zones: true },
    },
  ],
  rois: [],
  zones: [],
  people: [{ id: "A" }, { id: "B" }],
  names: { cam: "Review of Camelyon", sam: "Review of Sam" },
  templates: [{ id: "sn", name: "Sentinel", version: "v1", kind: "", retired: false, preset }],
  defaultTemplateId: "sn",
  forms: [{ key: "default", name: "Default", questions: [] }],
  today: "2026-12-01",
  defaults: { resultSetId: "cam", reviewerIds: [], due: "2026-12-10", reminders: "none" },
} as unknown as TaskData;

const task = {
  kind: "review",
  name: "Round 1",
  description: null,
  due_on: null,
  reminder_days: [],
  blinded: true,
  ai_hidden_first_read: false,
  start_mode: "guided",
  study_template_id: null,
  decision: { style: "certainty" },
  scopes: [{ kind: "all-regions" }],
  slides: [
    { slide_id: "s1", result_set_id: "c1", reviewer_ids: ["A"] },
    { slide_id: "s2", result_set_id: "c2", reviewer_ids: ["B"] },
    { slide_id: "s3", result_set_id: "c3", reviewer_ids: ["A", "B"] },
  ],
} as unknown as ReviewTaskDetail;

const reviewers = (draft: ReturnType<typeof initialDraft>) =>
  Object.fromEntries(
    slidesInTask(draft, data).map((slide, index) => [
      slide.id,
      ["A", "B"].filter((id) => perSlideOn(draft, slide.id, index, id)),
    ]),
  );

test("a duplicate keeps each slide's reviewers", () => {
  const draft = duplicatedDraft(initialDraft(data), data, task, "Round 1 copy");
  assert.equal(draft.split, "per");
  assert.deepEqual(reviewers(draft), { s1: ["A"], s2: ["B"], s3: ["A", "B"] });
});

test("swapping to a result set that covers fewer slides drops only the missing slide's pairs", () => {
  const copied = duplicatedDraft(initialDraft(data), data, task, "Round 1 copy");
  const swapped = { ...copied, resultSetId: "sam" };
  assert.deepEqual(
    slidesInTask(swapped, data).map((slide) => slide.id),
    ["s2", "s3"],
  );
  assert.deepEqual(reviewers(swapped), { s2: ["B"], s3: ["A", "B"] });
});
