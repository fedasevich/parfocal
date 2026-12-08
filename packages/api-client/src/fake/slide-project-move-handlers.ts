import { HttpResponse, http, type RequestHandler } from "msw";
import type { SlideMovePreview, SlideMoveRequest, SlidesMoved } from "../generated/api.ts";
import { editedSlideLabel, moveSlideToProject } from "./folder-handlers.ts";
import { slides } from "./scenario.ts";
import {
  type Held,
  holdings,
  problem,
  projectOf,
  refTo,
  refusalOf,
  selectionOf,
} from "./slide-delete-handlers.ts";
import { slideEditsOf } from "./task-slide-edits.ts";
import { toReviewTaskDetail } from "./work-handlers.ts";

const refusalOfMove = (
  source: NonNullable<ReturnType<typeof projectOf>>,
  target: NonNullable<ReturnType<typeof projectOf>>,
  ids: readonly string[],
) => {
  if (source.code === target.code)
    return {
      held: [] as Held[],
      refusal: problem(
        400,
        "move-within-project",
        "Pick a different project to move the slides to",
        "Pick a different project to move the slides to.",
      ),
    };
  const held = holdings(source.code, ids);
  const worked = refusalOf(held, "moved");
  if (worked !== undefined) return { held, refusal: worked };
  const emptied = held.find(
    (item) => toReviewTaskDetail(item.task).slides.length <= item.slideIds.length,
  );
  if (emptied !== undefined)
    return {
      held,
      refusal: problem(
        409,
        "task-would-be-empty",
        "This would leave a task with no slides",
        `Task ${emptied.task.code} would be left with no slides. Add another slide to it or delete the task first.`,
      ),
    };
  const taken = ids
    .map((id) => slides.find((slide) => slide.id === id))
    .find((slide) =>
      slides.some(
        (other) =>
          other.project === target.code &&
          other.folderName === null &&
          editedSlideLabel(other) === (slide === undefined ? "" : editedSlideLabel(slide)),
      ),
    );
  if (taken !== undefined)
    return {
      held,
      refusal: problem(
        409,
        "slide-label-taken",
        "Another slide in the target project already has this label",
        `The target project already has a slide called ${editedSlideLabel(taken)}. Rename one of them first.`,
      ),
    };
  return { held, refusal: undefined };
};

const plan = (projectId: string, targetId: string, ids: readonly string[]) => {
  const source = selectionOf(projectId, ids, false);
  const target = projectOf(targetId);
  if (source === undefined || target === undefined) {
    return { failure: problem(404, "not-found", "Slide not found"), held: [] as Held[], target };
  }
  const { held, refusal } = refusalOfMove(source, target, ids);
  return { failure: refusal, held, target };
};

export const slideProjectMoveHandlers = (): RequestHandler[] => [
  http.post<{ projectId: string }, SlideMoveRequest>(
    "*/api/projects/:projectId/slides/move-check",
    async ({ params, request }) => {
      const body = await request.json();
      const { failure, held } = plan(params.projectId, body.target_project_id, body.slide_ids);
      if (failure !== undefined) return failure;
      const preview: SlideMovePreview = {
        slides: body.slide_ids.length,
        tasks: held.map((item) => refTo(item.task)),
        result_sets: body.slide_ids.reduce(
          (sum, id) => sum + (slides.find((slide) => slide.id === id)?.sets.length ?? 0),
          0,
        ),
        drawn_objects: 0,
        comments: 0,
        classes_without_match: [],
      };
      return HttpResponse.json(preview);
    },
  ),
  http.post<{ projectId: string }, SlideMoveRequest>(
    "*/api/projects/:projectId/slides/move",
    async ({ params, request }) => {
      const body = await request.json();
      const { failure, held, target } = plan(
        params.projectId,
        body.target_project_id,
        body.slide_ids,
      );
      if (failure !== undefined || target === undefined) return failure;
      for (const item of held) {
        const changed = slideEditsOf(item.task.id);
        for (const id of item.slideIds) {
          changed.added = changed.added.filter((added) => added !== id);
          changed.removed.add(id);
        }
        item.task.slides -= item.slideIds.length;
      }
      for (const id of body.slide_ids) {
        const slide = slides.find((item) => item.id === id);
        if (slide !== undefined) moveSlideToProject(slide, target.code);
      }
      const moved: SlidesMoved = {
        slide_ids: [...body.slide_ids],
        target_project_id: target.id,
        removed_from_tasks: held.map((item) => refTo(item.task)),
      };
      return HttpResponse.json(moved);
    },
  ),
];
