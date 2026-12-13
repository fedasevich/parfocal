import { HttpResponse, http, type RequestHandler } from "msw";
import type { TaskDeletion, TaskSlideOrder, TaskSlidesAdd } from "../generated/api.ts";
import { type PersonKey, people, reviewTasks } from "./scenario.ts";
import { slideEditsOf } from "./task-slide-edits.ts";
import { toReviewTaskDetail } from "./work-handlers.ts";

const problem = (status: number, code: string, title: string) =>
  HttpResponse.json({ type: "about:blank", title, status, code }, { status });

const taskOf = (taskId: string | readonly string[] | undefined) =>
  reviewTasks.find((candidate) => candidate.id === taskId);

const decisionsOf = (progress: Partial<Record<PersonKey, number>>) =>
  Object.values(progress).reduce<number>((total, done) => total + (done ?? 0), 0);

const deletion = http.get<{ taskId: string }>(
  "*/api/review-tasks/:taskId/deletion",
  ({ params }) => {
    const task = taskOf(params.taskId);
    if (task === undefined) return undefined;
    const body: TaskDeletion = {
      decisions: decisionsOf(task.progress),
      reviewers: task.reviewers.length,
      slides: task.slides,
    };
    return HttpResponse.json(body);
  },
);

const remove = http.delete<{ taskId: string }>("*/api/review-tasks/:taskId", ({ params }) => {
  const task = taskOf(params.taskId);
  if (task === undefined) return undefined;
  reviewTasks.splice(reviewTasks.indexOf(task), 1);
  return new HttpResponse(null, { status: 204 });
});

const removeReviewer = http.delete<{ taskId: string; userId: string }>(
  "*/api/review-tasks/:taskId/reviewers/:userId",
  ({ params }) => {
    const task = taskOf(params.taskId);
    if (task === undefined) return undefined;
    if (task.status === "signed") return problem(409, "task-signed-off", "This task is signed off");
    const key = (Object.keys(people) as PersonKey[]).find(
      (candidate) => people[candidate].id === params.userId,
    );
    if (key === undefined || !task.reviewers.includes(key))
      return problem(404, "not-on-task", "This person reviews no slide of this task");
    if ((task.progress[key] ?? 0) > 0)
      return problem(
        409,
        "reviewer-started",
        "This reviewer has started slides of this task, so they stay. Reassign the rest instead",
      );
    if (task.reviewers.length === 1)
      return problem(409, "last-reviewer", "A task keeps at least one reviewer");
    task.reviewers.splice(task.reviewers.indexOf(key), 1);
    delete task.progress[key];
    return HttpResponse.json(toReviewTaskDetail(task));
  },
);

const addSlides = http.post<{ taskId: string }, TaskSlidesAdd>(
  "*/api/review-tasks/:taskId/slides",
  async ({ params, request }) => {
    const task = taskOf(params.taskId);
    if (task === undefined) return undefined;
    if (task.status === "signed") return problem(409, "task-signed-off", "This task is signed off");
    const body = await request.json();
    const changed = slideEditsOf(task.id);
    for (const id of body.slide_ids) {
      changed.removed.delete(id);
      changed.added.push(id);
    }
    task.slides += body.slide_ids.length;
    return HttpResponse.json(toReviewTaskDetail(task), { status: 201 });
  },
);

const removeSlide = http.delete<{ taskId: string; slideId: string }>(
  "*/api/review-tasks/:taskId/slides/:slideId",
  ({ params }) => {
    const task = taskOf(params.taskId);
    if (task === undefined) return undefined;
    if (task.status === "signed") return problem(409, "task-signed-off", "This task is signed off");
    const detail = toReviewTaskDetail(task);
    const slide = detail.slides.find((candidate) => candidate.slide_id === params.slideId);
    if (slide === undefined)
      return problem(400, "unknown-task-slide", "Every slide must belong to this task");
    if (detail.slides.length === 1)
      return problem(409, "last-slide", "A task keeps at least one slide");
    if ((slide.decision_count ?? 0) > 0)
      return problem(
        409,
        "slide-has-decisions",
        "This slide already has decisions, so it stays in the task",
      );
    const changed = slideEditsOf(task.id);
    changed.added = changed.added.filter((id) => id !== params.slideId);
    changed.removed.add(params.slideId);
    task.slides -= 1;
    return HttpResponse.json(toReviewTaskDetail(task));
  },
);

const reorderSlides = http.put<{ taskId: string }, TaskSlideOrder>(
  "*/api/review-tasks/:taskId/slide-order",
  async ({ params, request }) => {
    const task = taskOf(params.taskId);
    if (task === undefined) return undefined;
    if (task.status === "signed") return problem(409, "task-signed-off", "This task is signed off");
    const body = await request.json();
    const present = toReviewTaskDetail(task).slides.map((slide) => slide.slide_id);
    if (
      new Set(body.slide_ids).size !== body.slide_ids.length ||
      body.slide_ids.length !== present.length ||
      !body.slide_ids.every((id) => present.includes(id))
    )
      return problem(
        400,
        "bad-request",
        "The order must list every slide of the task exactly once",
      );
    slideEditsOf(task.id).order = [...body.slide_ids];
    return HttpResponse.json(toReviewTaskDetail(task));
  },
);

export const taskEditHandlers = (): RequestHandler[] => [
  deletion,
  remove,
  removeReviewer,
  addSlides,
  removeSlide,
  reorderSlides,
];
