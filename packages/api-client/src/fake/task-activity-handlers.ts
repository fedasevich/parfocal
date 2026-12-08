import { HttpResponse, http, type RequestHandler } from "msw";
import type { ActivityEvent, TaskActivity } from "../generated/api.ts";
import {
  type PersonKey,
  people,
  projectByCode,
  reviewTasks,
  type ScenarioReviewTask,
  threads,
} from "./scenario.ts";
import { comments, rt13, rt18 } from "./scenario-review.ts";

const hour = 3_600_000;
const edits = new Map<string, number>();

export const noteTaskEdit = (taskId: string, at: number) => {
  edits.set(taskId, at);
};

const createdOf = (task: ScenarioReviewTask) => `${task.sentOn}T09:00:00+02:00`;

export const activityOf = (task: ScenarioReviewTask): TaskActivity => {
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
    if (at) events.push({ kind: "decided", at, user_id: people[key].id });
    return { user_id: people[key].id, last_decision_at: at };
  });
  const edited = edits.get(task.id);
  if (edited !== undefined)
    events.push({ kind: "edited", at: new Date(edited).toISOString(), user_id: null });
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
      events.push({ kind: "commented", at: item.at, user_id: people[item.by].id });
  events.sort((a, b) => b.at.localeCompare(a.at));
  return {
    task_id: task.id,
    created_at: created,
    created_by_user_id: owner,
    last_changed_at: changedAt,
    signed_off_at: signed,
    signed_off_by_user_id: signed ? owner : null,
    open_disagreements: task.status === "review" ? 2 : 0,
    reviewers,
    events,
  };
};

export const lastChangeOf = (task: ScenarioReviewTask): string => activityOf(task).last_changed_at;

const activity = http.get<{ taskId: string }>(
  "*/api/review-tasks/:taskId/activity",
  ({ params }) => {
    const task = [...reviewTasks, rt13, rt18].find((candidate) => candidate.id === params.taskId);
    return task === undefined ? undefined : HttpResponse.json(activityOf(task));
  },
);

export const taskActivityHandlers = (): RequestHandler[] => [activity];
