import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewTask } from "@parfocal/api-client";
import {
  type TaskListFilters,
  type TaskLookup,
  taskFilterChoices,
  taskListView,
} from "../src/screens/project/task-list-view.ts";

const today = new Date(2026, 11, 23, 12, 0);

const task = (
  number: number,
  kind: "review" | "annotate",
  due_on: string | null,
  changed: string,
) =>
  ({
    id: `t${number}`,
    number,
    code: `RT-${number}`,
    name: `Task ${number}`,
    kind,
    due_on,
    created_at: `2026-11-0${number}T09:00:00Z`,
    last_changed_at: `${changed}T10:00:00`,
  }) as ReviewTask;

const tasks = [
  task(1, "review", "2026-12-20", "2026-12-23"),
  task(2, "review", "2026-12-28", "2026-12-19"),
  task(3, "annotate", null, "2026-12-01"),
  task(4, "review", "2027-02-01", "2026-10-01"),
];

const ana = { id: "a", name: "Ana Nováková" };
const ben = { id: "b", name: "Ben Kos" };

const looks: TaskLookup = new Map([
  ["t1", { status: "In review", people: [ana], done: 1, total: 4, waiting: true }],
  ["t2", { status: "Ready to sign off", people: [ben], done: 2, total: 2, waiting: true }],
  ["t3", { status: "Assigned", people: [ana, ben], done: 0, total: 6, waiting: false }],
  ["t4", { status: "Signed off", people: [ben], done: 1, total: 2, waiting: false }],
]);

const none: TaskListFilters = {
  query: "",
  status: undefined,
  kind: undefined,
  reviewer: undefined,
  due: undefined,
  changed: undefined,
  waiting: false,
  sort: "code",
};

const shown = (patch: Partial<TaskListFilters>) =>
  taskListView(tasks, looks, { ...none, ...patch }, today).tasks.map((item) => item.number);

test("each sort orders the tasks its own way", () => {
  assert.deepEqual(shown({}), [1, 2, 3, 4]);
  assert.deepEqual(shown({ sort: "changed" }), [1, 2, 3, 4]);
  assert.deepEqual(shown({ sort: "finished" }), [3, 1, 2, 4]);
  assert.deepEqual(shown({ sort: "due" }), [1, 2, 4, 3]);
  assert.deepEqual(shown({ sort: "newest" }), [4, 3, 2, 1]);
});

test("each filter narrows alone", () => {
  assert.deepEqual(shown({ query: "novakova" }), [1, 3]);
  assert.deepEqual(shown({ kind: "annotate" }), [3]);
  assert.deepEqual(shown({ status: "signed" }), [4]);
  assert.deepEqual(shown({ reviewer: "a" }), [1, 3]);
  assert.deepEqual(shown({ due: "overdue" }), [1]);
  assert.deepEqual(shown({ due: "week" }), [2]);
  assert.deepEqual(shown({ due: "none" }), [3]);
  assert.deepEqual(shown({ changed: "today" }), [1]);
  assert.deepEqual(shown({ changed: "week" }), [1, 2]);
  assert.deepEqual(shown({ changed: "month" }), [1, 2, 3]);
  assert.deepEqual(shown({ waiting: true }), [1, 2]);
});

test("filters and sorts work together", () => {
  assert.deepEqual(shown({ reviewer: "a", changed: "month", sort: "finished" }), [3, 1]);
  assert.deepEqual(shown({ reviewer: "b", waiting: true, status: "ready" }), [2]);
  assert.deepEqual(shown({ reviewer: "a", due: "week" }), []);
});

test("the chip counts match the rows each chip would show", () => {
  const view = taskListView(tasks, looks, { ...none, reviewer: "b", status: "ready" }, today);
  assert.equal(view.waitingCount, 1);
  assert.deepEqual(Object.fromEntries(view.counts), {
    "Ready to sign off": 1,
    Assigned: 1,
    "Signed off": 1,
  });
  const waiting = taskListView(tasks, looks, { ...none, waiting: true }, today);
  assert.deepEqual(Object.fromEntries(waiting.counts), {
    "In review": 1,
    "Ready to sign off": 1,
  });
});

test("only choices that would change the list are offered", () => {
  const choices = taskFilterChoices(tasks, looks, today);
  assert.deepEqual(
    choices.reviewers.map((person) => person.name),
    ["Ana Nováková", "Ben Kos"],
  );
  assert.deepEqual(choices.kinds, ["review", "annotate"]);
  assert.deepEqual(choices.due, ["overdue", "week", "none"]);
  assert.deepEqual(choices.changed, ["today", "week", "month"]);
  const calm = taskFilterChoices(tasks.slice(0, 1), looks, today);
  assert.deepEqual(calm, { reviewers: [], kinds: [], due: [], changed: [] });
});
