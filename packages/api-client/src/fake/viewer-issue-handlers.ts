import { HttpResponse, http, type RequestHandler } from "msw";
import { countTaskOf } from "./count-store.ts";
import { projectSlideRows, toSlideResultSets } from "./project-handlers.ts";
import { toReviewObjects } from "./review-handlers.ts";
import { reviewTasks } from "./scenario.ts";
import { annotateStubTaskId } from "./scenario-review.ts";
import { slidePageOf } from "./slide-pages.ts";
import { fakeViewerIssue } from "./viewer-scene.ts";
import { reviewTaskDetailOf, toTaskStates } from "./work-handlers.ts";

export const fakeWithdrawnAt = "2026-10-16T09:30:00Z";

const taskWithdrawn = () =>
  HttpResponse.json(
    {
      type: "about:blank",
      title: "The task was withdrawn. There is nothing left to decide",
      status: 409,
      code: "task-withdrawn",
    },
    { status: 409 },
  );

const fakeSignedOffAt = "2026-10-15T16:00:00Z";

const refusedDecision = () => {
  const issue = fakeViewerIssue();
  if (issue === "withdrawn") return taskWithdrawn();
  return issue === "connlost" ? HttpResponse.error() : undefined;
};

const restoredTasks = new Set<string>();

const fakeReadyInSeconds = 20;

const orderPreparing = (taskId: string, slideId: string) =>
  HttpResponse.json({
    ...toReviewObjects(taskId, slideId),
    objects: [],
    order: "preparing",
    ready_in_seconds: fakeReadyInSeconds,
  });

export const viewerIssueHandlers = (): RequestHandler[] => [
  http.get<{ taskId: string }>("*/api/review-tasks/:taskId", ({ params }) => {
    const issue = fakeViewerIssue();
    if (issue !== "noresults" && issue !== "withdrawn") return undefined;
    if (params.taskId === annotateStubTaskId) return undefined;
    if (issue === "withdrawn" && restoredTasks.has(params.taskId)) return undefined;
    const detail = reviewTaskDetailOf(params.taskId);
    if (issue === "withdrawn") {
      return HttpResponse.json({
        ...detail,
        withdrawn_at: fakeWithdrawnAt,
        withdrawn_by_user_id: detail.created_by_user_id,
      });
    }
    return HttpResponse.json({
      ...detail,
      slides: detail.slides.map((slide) => ({ ...slide, result_set_id: null })),
    });
  }),
  http.post<{ taskId: string }>("*/api/review-tasks/:taskId/restore", ({ params }) => {
    if (countTaskOf(params.taskId) !== undefined) return undefined;
    restoredTasks.add(params.taskId);
    return HttpResponse.json(reviewTaskDetailOf(params.taskId));
  }),
  http.put("*/api/review-tasks/:taskId/slides/:slideId/decisions/:objectId", refusedDecision),
  http.post("*/api/review-tasks/:taskId/slides/:slideId/decisions/batch", refusedDecision),
  http.get<{ taskId: string }>("*/api/review-tasks/:taskId/states", ({ params }) => {
    const task = reviewTasks.find((candidate) => candidate.id === params.taskId);
    if (fakeViewerIssue() !== "signedoff" || task === undefined) return undefined;
    return HttpResponse.json({ ...toTaskStates(task), signed_off_at: fakeSignedOffAt });
  }),
  http.post("*/api/review-tasks/:taskId/slides/:slideId/submit", () =>
    fakeViewerIssue() === "submitfail"
      ? HttpResponse.json(
          { type: "about:blank", title: "The review was not sent", status: 500, code: "server" },
          { status: 500 },
        )
      : undefined,
  ),
  http.get<{ taskId: string; slideId: string }>(
    "*/api/review-tasks/:taskId/slides/:slideId/objects",
    ({ params }) =>
      fakeViewerIssue() === "preparing"
        ? orderPreparing(params.taskId, params.slideId)
        : fakeViewerIssue() === "noresults" || fakeViewerIssue() === "empty"
          ? HttpResponse.json({ ...toReviewObjects(params.taskId, params.slideId), objects: [] })
          : undefined,
  ),
  http.get("*/api/me/slides", ({ request }) => {
    const projectId = new URL(request.url).searchParams.get("project_id");
    if (fakeViewerIssue() !== "slidefail" || !projectId) return undefined;
    const rows = projectSlideRows(projectId).map((slide) => ({
      ...slide,
      high_power_unreadable: true,
    }));
    return HttpResponse.json(slidePageOf(rows, request));
  }),
  http.get<{ slideId: string }>("*/api/slides/:slideId/result-sets", ({ params }) => {
    const issue = fakeViewerIssue();
    if (issue !== "importing" && issue !== "importfail") return undefined;
    return HttpResponse.json(
      toSlideResultSets(params.slideId).map((set, index) =>
        index > 0
          ? set
          : issue === "importing"
            ? { ...set, status: "importing" as const }
            : { ...set, status: "failed" as const, error_code: "geometry-unreadable" },
      ),
    );
  }),
  http.post(
    "*/api/slides/:slideId/high-power-failure",
    () => new HttpResponse(null, { status: 204 }),
  ),
];
