import { HttpResponse, http, type RequestHandler } from "msw";
import type { ActivityEvent, TaskActivity } from "../generated/api.ts";
import {
  type PersonKey,
  people,
  projectByCode,
  reviewTasks,
  type ScenarioReviewTask,
  slides,
  threads,
} from "./scenario.ts";
import { comments, rt13, rt18 } from "./scenario-review.ts";
import { fakeView } from "./view.ts";

const hour = 3_600_000;
const minute = 60_000;
const defaultLimit = 10;
const edits = new Map<string, { at: number; fields: string }[]>();

export const noteTaskEdit = (taskId: string, at: number, fields: string) => {
  edits.set(taskId, [...(edits.get(taskId) ?? []), { at, fields }]);
};

const pageOf = (events: ActivityEvent[], before: string | null, limit: number) => {
  const cutoff = before === null ? Infinity : Date.parse(before);
  const older = events.filter((event) => Date.parse(event.at) < cutoff);
  let cut = limit;
  while (cut < older.length && older[cut]?.at === older[cut - 1]?.at) cut += 1;
  if (cut >= older.length) return { shown: older, nextBefore: null };
  return { shown: older.slice(0, cut), nextBefore: older[cut - 1]?.at ?? null };
};

const createdOf = (task: ScenarioReviewTask) => `${task.sentOn}T09:00:00+02:00`;

export const activityOf = (
  task: ScenarioReviewTask,
  before: string | null = null,
  limit = defaultLimit,
): TaskActivity => {
  const created = createdOf(task);
  const owner = people[projectByCode(task.project).owner].id;
  const events: ActivityEvent[] = [{ kind: "created", at: created, user_id: owner }];
  const reviewers = task.reviewers.map((key: PersonKey, index) => {
    events.push({
      kind: "assigned",
      at: new Date(Date.parse(created) + 60_000).toISOString(),
      user_id: people[key].id,
    });
    const started = (task.progress[key] ?? 0) > 0;
    const at = started
      ? new Date(Date.parse(created) + (index + 1) * 26 * hour).toISOString()
      : null;
    if (at) {
      const earlier = Math.max((task.progress[key] ?? 0) - 1, 0);
      for (let step = earlier; step >= 0; step -= 1)
        events.push({
          kind: "decided",
          at: new Date(Date.parse(at) - step * 4 * minute).toISOString(),
          user_id: people[key].id,
        });
    }
    return { user_id: people[key].id, last_decision_at: at };
  });
  for (const edit of edits.get(task.id) ?? [])
    events.push({
      kind: "edited",
      at: new Date(edit.at).toISOString(),
      user_id: owner,
      detail: edit.fields,
    });
  const signed =
    task.status === "signed" ? new Date(Date.parse(created) + 5 * 24 * hour).toISOString() : null;
  if (signed) events.push({ kind: "signed-off", at: signed, user_id: owner });
  events.sort((a, b) => b.at.localeCompare(a.at));
  const changedAt = events[0]?.at ?? created;
  const anchors = new Set(
    threads.filter((thread) => thread.task === task.code).map((thread) => thread.anchor),
  );
  for (const item of comments)
    if (anchors.has(item.anchor))
      events.push({
        kind: "commented",
        at: item.at,
        user_id: people[item.by].id,
        slide_id: slides.find((slide) => slide.project === task.project)?.id ?? null,
      });
  events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const viewer = fakeView().viewer;
  const whole = projectByCode(task.project).owner === viewer;
  const mine = people[viewer].id;
  const visible = whole
    ? events
    : events.filter(
        (event) =>
          event.kind === "created" ||
          event.kind === "edited" ||
          event.kind === "signed-off" ||
          event.user_id === mine,
      );
  const { shown, nextBefore } = pageOf(visible, before, limit);
  return {
    task_id: task.id,
    created_at: created,
    created_by_user_id: owner,
    last_changed_at: changedAt,
    signed_off_at: signed,
    signed_off_by_user_id: signed ? owner : null,
    open_disagreements: whole && task.status === "review" ? 2 : 0,
    reviewers: whole ? reviewers : reviewers.filter((row) => row.user_id === mine),
    events: shown,
    next_before: nextBefore,
  };
};

export const lastChangeOf = (task: ScenarioReviewTask): string =>
  activityOf(task, null, 1).last_changed_at;

const activity = http.get<{ taskId: string }>(
  "*/api/review-tasks/:taskId/activity",
  ({ params, request }) => {
    const query = new URL(request.url).searchParams;
    const limit = Number(query.get("limit") ?? defaultLimit);
    const task = [...reviewTasks, rt13, rt18].find((candidate) => candidate.id === params.taskId);
    return task === undefined
      ? undefined
      : HttpResponse.json(activityOf(task, query.get("before"), limit));
  },
);

export const taskActivityHandlers = (): RequestHandler[] => [activity];
