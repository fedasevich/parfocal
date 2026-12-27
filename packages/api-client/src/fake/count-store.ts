import type {
  CountEdit,
  CountSettings,
  Mark,
  ReviewTaskDetail,
  StainRules,
  StainStatus,
  TaskDraft,
} from "../generated/api.ts";
import { decisionSettingsFor } from "./decision-settings.ts";
import { taskDisplayFor } from "./display-settings.ts";
import { type PersonKey, people, projectByCode, uuid } from "./scenario.ts";

export type FakeMark = { cell: number; mark: Mark; by: string; at: string };

export type FakeCount = {
  revision: number;
  rules: StainRules;
  changedBy: string | null;
  changedAt: string | null;
  marks: FakeMark[];
  edits: CountEdit[];
  submittedAt: string | null;
  submittedBy: string | null;
  notCountable: string | null;
  first: Omit<FakeCount, "first"> | null;
};

type Store = {
  tasks: ReviewTaskDetail[];
  status: Record<string, StainStatus>;
  counts: Record<string, FakeCount>;
};

export type FakeCountRefusal = "stale" | "failed";

const storageKey = "parfocal.fake.task-counts";
const refusalKey = "parfocal.fake.count-refusal";

export const togetherCountTaskId = uuid(7, 31);
export const ownCountTaskId = uuid(7, 32);
export const finishedCountTaskId = uuid(7, 33);
export const countedSetId = uuid(6, 2);
const countedSlideId = uuid(5, 1);
const secondSlideId = uuid(5, 2);
const seededAt = "2026-10-15T09:00:00+02:00";
const wholeSlide = { kind: "whole-slide", count: null, score: null } as const;

export const ownerOf = (task: ReviewTaskDetail, userId: string) =>
  task.count?.way === "own" ? userId : "shared";

export const countKey = (taskId: string, slideId: string, owner: string) =>
  `${taskId}/${slideId}/${owner}`;

export const freshCount = (settings: CountSettings): FakeCount => ({
  revision: 0,
  rules: {
    cutoffs: [settings.cutoff ?? 0.2],
    undefined: settings.undefined ?? 0.03,
    hematoxylin: [0.65, 0.704, 0.286],
    dab: [0.268, 0.57, 0.776],
    classes_left_out: [],
  },
  changedBy: null,
  changedAt: null,
  marks: [],
  edits: [],
  submittedAt: null,
  submittedBy: null,
  notCountable: null,
  first: null,
});

const taskWith = (
  id: string,
  number: number,
  name: string,
  count: CountSettings,
  slideIds: string[],
  reviewers: PersonKey[],
): ReviewTaskDetail => ({
  id,
  project_id: projectByCode("P07").id,
  number,
  code: `RT-${number}`,
  name,
  description: null,
  kind: "count",
  classes: null,
  split: "everyone",
  scope: wholeSlide,
  scopes: [wholeSlide],
  only_inside: null,
  opinion_form_version: 1,
  blinded: count.way === "own",
  ai_hidden_first_read: false,
  start_mode: "viewer",
  due_on: "2026-10-30",
  reminder_days: [],
  study_template_id: null,
  study_template_version: null,
  analysis_template: "none",
  decision: decisionSettingsFor(`RT-${number}`),
  counts_as_changes: [],
  display: taskDisplayFor(`RT-${number}`),
  count: { ...count, started: false },
  created_by_user_id: people.DH.id,
  created_at: seededAt,
  last_changed_at: seededAt,
  slide_count: slideIds.length,
  reviewer_count: reviewers.length,
  slides: slideIds.map((slideId) => ({
    slide_id: slideId,
    result_set_id: countedSetId,
    reviewer_ids: reviewers.map((key) => people[key].id),
  })),
});

const marked = (by: PersonKey, cells: Partial<Record<Mark, number[]>>): FakeMark[] =>
  (Object.entries(cells) as [Mark, number[]][]).flatMap(([mark, numbers]) =>
    numbers.map((cell) => ({ cell, mark, by: people[by].id, at: seededAt })),
  );

const changedCount = (
  by: PersonKey,
  cutoff: number,
  marks: FakeMark[],
  submitted: boolean,
): FakeCount => {
  const start = freshCount({ way: "own" });
  const { first: _, ...body } = {
    ...start,
    revision: 1,
    rules: { ...start.rules, cutoffs: [cutoff] },
    changedBy: people[by].id,
    changedAt: seededAt,
    marks,
    submittedAt: submitted ? seededAt : null,
    submittedBy: submitted ? people[by].id : null,
  };
  return { ...body, first: submitted ? body : null };
};

const seed = (): Store => {
  const own = (taskId: string, by: PersonKey) => countKey(taskId, countedSlideId, people[by].id);
  const simona = marked("SM", { positive: [4, 12], negative: [31, 57], "left-out": [90] });
  return {
    tasks: [
      taskWith(
        togetherCountTaskId,
        31,
        "Ki-67 count together",
        { way: "together", cutoff: 0.2, undefined: 0.03 },
        [countedSlideId, secondSlideId],
        ["LM", "SM", "DH"],
      ),
      taskWith(
        ownCountTaskId,
        32,
        "Ki-67 count, each their own",
        { way: "own", cutoff: 0.2, undefined: 0.03 },
        [countedSlideId],
        ["LM", "SM", "DH"],
      ),
      taskWith(
        finishedCountTaskId,
        33,
        "Ki-67 count, all submitted",
        { way: "own", cutoff: 0.2, undefined: 0.03 },
        [countedSlideId],
        ["LM", "SM", "DH"],
      ),
    ],
    status: { [countedSetId]: "ready" },
    counts: {
      [countKey(togetherCountTaskId, countedSlideId, "shared")]: changedCount(
        "SM",
        0.22,
        simona,
        false,
      ),
      [own(ownCountTaskId, "SM")]: changedCount("SM", 0.22, simona, true),
      [own(finishedCountTaskId, "LM")]: changedCount(
        "LM",
        0.2,
        marked("LM", { positive: [4], negative: [57] }),
        true,
      ),
      [own(finishedCountTaskId, "SM")]: changedCount("SM", 0.24, simona, true),
      [own(finishedCountTaskId, "DH")]: changedCount("DH", 0.18, [], true),
    },
  };
};

let memory: Store | null = null;

const session = () => (typeof sessionStorage === "undefined" ? null : sessionStorage);

export function readCounts(): Store {
  const stored = session()?.getItem(storageKey);
  if (stored) return JSON.parse(stored) as Store;
  memory ??= seed();
  return memory;
}

export function writeCounts(change: (store: Store) => Store): void {
  memory = change(readCounts());
  session()?.setItem(storageKey, JSON.stringify(memory));
}

export function resetFakeTaskCounts(): void {
  memory = null;
  session()?.removeItem(storageKey);
  setFakeCountRefusal(null);
}

let refusing: FakeCountRefusal | null = null;

export function setFakeCountRefusal(next: FakeCountRefusal | null): void {
  refusing = next;
  if (next === null) session()?.removeItem(refusalKey);
  else session()?.setItem(refusalKey, next);
}

export const fakeCountRefusal = (): FakeCountRefusal | null => {
  const stored = session()?.getItem(refusalKey);
  return stored === "stale" || stored === "failed" ? stored : refusing;
};

const hasStarted = (store: Store, taskId: string) =>
  Object.keys(store.counts).some((key) => key.startsWith(`${taskId}/`));

const told = (store: Store, task: ReviewTaskDetail): ReviewTaskDetail =>
  task.count ? { ...task, count: { ...task.count, started: hasStarted(store, task.id) } } : task;

export function countTasks(): ReviewTaskDetail[] {
  const store = readCounts();
  return store.tasks.map((task) => told(store, task));
}

export const countTaskOf = (taskId: string) => countTasks().find((task) => task.id === taskId);

export const submittedAtOf = (
  task: ReviewTaskDetail,
  slideId: string,
  userId: string,
): string | null =>
  readCounts().counts[countKey(task.id, slideId, ownerOf(task, userId))]?.submittedAt ?? null;

export function keepCountTask(created: ReviewTaskDetail, draft: TaskDraft): ReviewTaskDetail {
  const number = Math.max(39, ...readCounts().tasks.map((task) => task.number)) + 1;
  const task: ReviewTaskDetail = {
    ...created,
    id: uuid(7, number),
    number,
    code: `RT-${number}`,
    classes: null,
    blinded: draft.count?.way === "own",
    count: {
      cutoff: 0.2,
      undefined: 0.03,
      ...(draft.count ?? { way: "together" }),
      started: false,
    },
  };
  writeCounts((store) => ({ ...store, tasks: [...store.tasks, task] }));
  return task;
}

export function removeCountTask(taskId: string): void {
  writeCounts((store) => ({
    ...store,
    tasks: store.tasks.filter((task) => task.id !== taskId),
    counts: Object.fromEntries(
      Object.entries(store.counts).filter(([key]) => !key.startsWith(`${taskId}/`)),
    ),
  }));
}

export function changeCountTask(taskId: string, change: Partial<ReviewTaskDetail>): void {
  writeCounts((store) => ({
    ...store,
    tasks: store.tasks.map((task) => (task.id === taskId ? { ...task, ...change } : task)),
  }));
}
