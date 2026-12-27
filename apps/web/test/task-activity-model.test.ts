import assert from "node:assert/strict";
import { test } from "node:test";
import type { ActivityEvent } from "@parfocal/api-client";
import {
  attentionOf,
  changeLabels,
  foldActivity,
} from "../src/screens/project/task-activity-model.ts";

const today = new Date(2026, 9, 15, 14, 30);
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 9, day, hour, minute).toISOString();
const event = (
  kind: ActivityEvent["kind"],
  user: string | null,
  when: string,
  extra: Partial<ActivityEvent> = {},
): ActivityEvent => ({ kind, user_id: user, at: when, ...extra });

test("consecutive events of one kind fold into one line with the latest time and every person", () => {
  const days = foldActivity(
    [
      event("submitted", "rhea", at(15, 12, 5)),
      event("submitted", "remy", at(15, 12, 1)),
      event("submitted", "rhea", at(15, 11, 50)),
      event("submitted", "remy", at(15, 11, 40)),
    ],
    today,
  );
  assert.equal(days.length, 1);
  assert.equal(days[0]?.lines.length, 1);
  const line = days[0]?.lines[0];
  assert.equal(line?.count, 4);
  assert.deepEqual(line?.userIds, ["rhea", "remy"]);
  assert.equal(line?.at, at(15, 12, 5));
});

test("a different kind in between keeps the repeats on separate lines", () => {
  const days = foldActivity(
    [
      event("decided", "rhea", at(15, 12)),
      event("commented", "remy", at(15, 11)),
      event("decided", "rhea", at(15, 10)),
    ],
    today,
  );
  assert.deepEqual(
    days[0]?.lines.map((line) => line.kind),
    ["decided", "commented", "decided"],
  );
});

test("events are grouped by day and the day counts back from today", () => {
  const days = foldActivity(
    [
      event("decided", "rhea", at(15, 9)),
      event("decided", "rhea", at(14, 17)),
      event("decided", "rhea", at(10, 9)),
    ],
    today,
  );
  assert.deepEqual(
    days.map((day) => day.daysAgo),
    [0, 1, 5],
  );
  assert.equal(days.length, 3);
});

test("a repeat does not fold across two days", () => {
  const days = foldActivity(
    [event("decided", "rhea", at(15, 0, 5)), event("decided", "rhea", at(14, 23, 55))],
    today,
  );
  assert.equal(days.length, 2);
});

test("edits fold only for the same person and join what they changed", () => {
  const days = foldActivity(
    [
      event("edited", "ada", at(15, 12), { detail: "due_on" }),
      event("edited", "ada", at(15, 11), { detail: "slide_ids,due_on" }),
      event("edited", "bo", at(15, 10), { detail: "name" }),
    ],
    today,
  );
  const lines = days[0]?.lines ?? [];
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0]?.changes, ["the due date", "the slides"]);
  assert.equal(lines[0]?.count, 2);
  assert.deepEqual(lines[1]?.changes, ["the name"]);
});

test("comments collect the slides they were left on and the created event is hidden", () => {
  const days = foldActivity(
    [
      event("commented", "remy", at(15, 12), { slide_id: "s3" }),
      event("commented", "remy", at(15, 11), { slide_id: "s3" }),
      event("created", "ada", at(9, 9)),
    ],
    today,
  );
  assert.equal(days.length, 1);
  assert.deepEqual(days[0]?.lines[0]?.slideIds, ["s3"]);
  assert.equal(days[0]?.lines[0]?.count, 2);
});

test("unknown change fields read as the settings", () => {
  assert.deepEqual(changeLabels("mystery"), ["the settings"]);
  assert.deepEqual(changeLabels(null), []);
  assert.deepEqual(changeLabels("count, only_inside"), ["the counting rules", "where to look"]);
});

const base = {
  open: 0,
  signedOff: false,
  allDone: false,
  dueOn: "2026-10-20",
  today,
  behind: [{ name: "Remy", done: 2, total: 6 }],
};

test("open disagreements come before everything else that waits", () => {
  assert.deepEqual(attentionOf({ ...base, open: 2, allDone: true }), {
    kind: "disagreements",
    open: 2,
  });
});

test("a finished task offers sign off and a signed off one shows nothing", () => {
  assert.deepEqual(attentionOf({ ...base, allDone: true }), { kind: "sign-off" });
  assert.equal(attentionOf({ ...base, allDone: true, signedOff: true }), null);
});

test("reviewers behind count only after the due date", () => {
  assert.equal(attentionOf(base), null);
  assert.deepEqual(attentionOf({ ...base, dueOn: "2026-10-10" }), {
    kind: "behind",
    names: ["Remy"],
  });
  assert.equal(attentionOf({ ...base, dueOn: null }), null);
});
