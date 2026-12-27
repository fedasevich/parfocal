import type { ReviewTask } from "@parfocal/api-client";
import { daysBetween, parseDay } from "../format.ts";

export const taskSorts = ["code", "changed", "finished", "due", "newest"] as const;
export const taskKinds = ["review", "annotate", "count"] as const;
export const taskDueChoices = ["overdue", "week", "none"] as const;
export const taskChangedChoices = ["today", "week", "month"] as const;
export const taskStatusKeys = [
  "assigned",
  "in-review",
  "counting",
  "ready",
  "counted",
  "signed",
] as const;

export type TaskSort = (typeof taskSorts)[number];
export type TaskDue = (typeof taskDueChoices)[number];
export type TaskChanged = (typeof taskChangedChoices)[number];
export type TaskStatusKey = (typeof taskStatusKeys)[number];

export const taskStatusByKey: Record<TaskStatusKey, string> = {
  assigned: "Assigned",
  "in-review": "In review",
  counting: "Counting",
  ready: "Ready to sign off",
  counted: "Counted",
  signed: "Signed off",
};

export type TaskLook = {
  status: string;
  people: { id: string; name: string }[];
  done: number;
  total: number;
  waiting: boolean;
};

export type TaskLookup = Map<string, TaskLook>;

export type TaskListFilters = {
  query: string;
  status: TaskStatusKey | undefined;
  kind: ReviewTask["kind"] | undefined;
  reviewer: string | undefined;
  due: TaskDue | undefined;
  changed: TaskChanged | undefined;
  waiting: boolean;
  sort: TaskSort;
};

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const changedWithin: Record<TaskChanged, number> = { today: 1, week: 7, month: 30 };

const isFinished = (look: TaskLook | undefined) =>
  look?.status === taskStatusByKey.signed || look?.status === taskStatusByKey.counted;

function isDue(task: ReviewTask, look: TaskLook | undefined, choice: TaskDue, today: Date) {
  if (choice === "none") return task.due_on === null;
  if (task.due_on === null) return false;
  const days = daysBetween(today, parseDay(task.due_on));
  if (choice === "overdue") return days < 0 && !isFinished(look);
  return days >= 0 && days <= 7;
}

const changedIn = (task: ReviewTask, choice: TaskChanged, today: Date) =>
  daysBetween(new Date(task.last_changed_at), today) < changedWithin[choice];

const finishedShare = (look: TaskLook | undefined) => {
  if (isFinished(look)) return 1;
  return look && look.total > 0 ? look.done / look.total : 0;
};

const byDue = (a: ReviewTask, b: ReviewTask) =>
  (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || b.number - a.number;

const sorterOf = (sort: TaskSort, looks: TaskLookup): ((a: ReviewTask, b: ReviewTask) => number) =>
  ({
    code: (a: ReviewTask, b: ReviewTask) => a.number - b.number,
    changed: (a: ReviewTask, b: ReviewTask) =>
      Date.parse(b.last_changed_at) - Date.parse(a.last_changed_at) || a.number - b.number,
    finished: (a: ReviewTask, b: ReviewTask) =>
      finishedShare(looks.get(a.id)) - finishedShare(looks.get(b.id)) || a.number - b.number,
    due: byDue,
    newest: (a: ReviewTask, b: ReviewTask) => b.created_at.localeCompare(a.created_at),
  })[sort];

export function taskListView(
  tasks: ReviewTask[],
  looks: TaskLookup,
  filters: TaskListFilters,
  today: Date,
) {
  const needle = fold(filters.query.trim());
  const status = filters.status ? taskStatusByKey[filters.status] : undefined;
  const narrowed = tasks.filter((task) => {
    const look = looks.get(task.id);
    if (filters.kind && task.kind !== filters.kind) return false;
    if (filters.reviewer && !look?.people.some((person) => person.id === filters.reviewer)) {
      return false;
    }
    if (filters.due && !isDue(task, look, filters.due, today)) return false;
    if (filters.changed && !changedIn(task, filters.changed, today)) return false;
    if (!needle) return true;
    const names = look?.people.map((person) => person.name) ?? [];
    return fold(`${task.code} ${task.name} ${names.join(" ")}`).includes(needle);
  });
  const hasStatus = (task: ReviewTask) => !status || looks.get(task.id)?.status === status;
  const isWaiting = (task: ReviewTask) => looks.get(task.id)?.waiting === true;
  const counts = new Map<string, number>();
  for (const task of narrowed) {
    if (filters.waiting && !isWaiting(task)) continue;
    const label = looks.get(task.id)?.status;
    if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const waitingCount = narrowed.filter((task) => hasStatus(task) && isWaiting(task)).length;
  const shown = narrowed
    .filter((task) => hasStatus(task) && (!filters.waiting || isWaiting(task)))
    .sort(sorterOf(filters.sort, looks));
  return { tasks: shown, counts, waitingCount };
}

const splits = (tasks: ReviewTask[], matches: (task: ReviewTask) => boolean) => {
  const count = tasks.filter(matches).length;
  return count > 0 && count < tasks.length;
};

export function taskFilterChoices(tasks: ReviewTask[], looks: TaskLookup, today: Date) {
  const people = new Map(
    tasks.flatMap((task) => looks.get(task.id)?.people ?? []).map((p) => [p.id, p.name]),
  );
  return {
    reviewers:
      people.size > 1
        ? [...people]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    kinds: taskKinds.filter((kind) => splits(tasks, (task) => task.kind === kind)),
    due: taskDueChoices.filter((choice) =>
      splits(tasks, (task) => isDue(task, looks.get(task.id), choice, today)),
    ),
    changed: taskChangedChoices.filter((choice) =>
      splits(tasks, (task) => changedIn(task, choice, today)),
    ),
  };
}
