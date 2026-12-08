import { HttpResponse, http, type RequestHandler } from "msw";
import type {
  DeletedSlide,
  SlideDeletionPreview,
  SlideSelection,
  SlidesDeleted,
  SlidesRestored,
  TaskRef,
} from "../generated/api.ts";
import {
  deletedSlideEntries,
  editedSlideLabel,
  editedSlideStain,
  isSlideDeleted,
  markSlideDeleted,
  unmarkSlideDeleted,
} from "./folder-handlers.ts";
import { projects, reviewTasks, slides } from "./scenario.ts";
import { slideEditsOf } from "./task-slide-edits.ts";
import { toReviewTaskDetail } from "./work-handlers.ts";

export const problem = (status: number, code: string, title: string, detail?: string) =>
  HttpResponse.json(
    { type: "about:blank", title, status, code, ...(detail === undefined ? {} : { detail }) },
    { status, headers: { "content-type": "application/problem+json" } },
  );

export const projectOf = (idOrCode: string) =>
  projects.find((item) => item.id === idOrCode || item.code === idOrCode);

export type Held = {
  task: (typeof reviewTasks)[number];
  slideIds: string[];
  worked: string | undefined;
};

export const holdings = (projectCode: string, ids: readonly string[]): Held[] =>
  reviewTasks
    .filter((task) => task.project === projectCode && task.status !== "signed")
    .map((task) => {
      const inTask = toReviewTaskDetail(task).slides.filter((slide) =>
        ids.includes(slide.slide_id),
      );
      const worked = inTask.find((slide) => (slide.decision_count ?? 0) > 0);
      return {
        task,
        slideIds: inTask.map((slide) => slide.slide_id),
        worked: worked?.slide_id,
      };
    })
    .filter((held) => held.slideIds.length > 0);

export const refTo = (task: Held["task"]): TaskRef => ({
  id: task.id,
  code: task.code,
  name: task.name,
});

export const refusalOf = (held: Held[], verb = "deleted") => {
  const blocked = held.find((item) => item.worked !== undefined);
  if (blocked === undefined) return undefined;
  const slide = slides.find((item) => item.id === blocked.worked);
  const label = slide === undefined ? "This slide" : editedSlideLabel(slide);
  return problem(
    409,
    "slide-in-task-with-decisions",
    "This slide is in a task with decisions",
    `${label} already has decisions in task ${blocked.task.code}, so it cannot be ${verb}. Its decisions keep it there, so delete the task first if the slide must ${verb === "moved" ? "move" : "go"}.`,
  );
};

export const selectionOf = (projectId: string, ids: readonly string[], deleted: boolean) => {
  const project = projectOf(projectId);
  if (project === undefined) return undefined;
  const found = ids.map((id) => slides.find((slide) => slide.id === id));
  if (
    found.some(
      (slide) =>
        slide === undefined ||
        slide.project !== project.code ||
        isSlideDeleted(slide.id) !== deleted,
    )
  )
    return undefined;
  return project;
};

export const slideDeleteHandlers = (): RequestHandler[] => [
  http.post<{ projectId: string }, SlideSelection>(
    "*/api/projects/:projectId/slides/deletion-check",
    async ({ params, request }) => {
      const { slide_ids: ids } = await request.json();
      const project = selectionOf(params.projectId, ids, false);
      if (project === undefined) return problem(404, "not-found", "Slide not found");
      const held = holdings(project.code, ids);
      const refusal = refusalOf(held);
      if (refusal !== undefined) return refusal;
      const body: SlideDeletionPreview = {
        slides: ids.length,
        tasks: held.map((i) => refTo(i.task)),
      };
      return HttpResponse.json(body);
    },
  ),
  http.post<{ projectId: string }, SlideSelection>(
    "*/api/projects/:projectId/slides/delete",
    async ({ params, request }) => {
      const { slide_ids: ids } = await request.json();
      const project = selectionOf(params.projectId, ids, false);
      if (project === undefined) return problem(404, "not-found", "Slide not found");
      const held = holdings(project.code, ids);
      const refusal = refusalOf(held);
      if (refusal !== undefined) return refusal;
      for (const item of held) {
        const changed = slideEditsOf(item.task.id);
        for (const id of item.slideIds) {
          changed.added = changed.added.filter((added) => added !== id);
          changed.removed.add(id);
        }
        item.task.slides -= item.slideIds.length;
      }
      for (const id of ids) markSlideDeleted(id);
      const body: SlidesDeleted = {
        slide_ids: [...ids],
        removed_from_tasks: held.map((item) => refTo(item.task)),
      };
      return HttpResponse.json(body);
    },
  ),
  http.post<{ projectId: string }, SlideSelection>(
    "*/api/projects/:projectId/slides/restore",
    async ({ params, request }) => {
      const { slide_ids: ids } = await request.json();
      const project = projectOf(params.projectId);
      const known = ids.every((id) =>
        slides.some((slide) => slide.id === id && slide.project === project?.code),
      );
      if (project === undefined || !known) return problem(404, "not-found", "Slide not found");
      for (const id of ids) unmarkSlideDeleted(id);
      const body: SlidesRestored = { slide_ids: [...ids] };
      return HttpResponse.json(body);
    },
  ),
  http.get<{ projectId: string }>("*/api/projects/:projectId/slides/deleted", ({ params }) => {
    const project = projectOf(params.projectId);
    if (project === undefined) return problem(404, "not-found", "Project not found");
    const rows = deletedSlideEntries()
      .flatMap(([id, at]) => {
        const slide = slides.find((item) => item.id === id && item.project === project.code);
        return slide === undefined ? [] : [{ slide, at }];
      })
      .reverse()
      .map(
        ({ slide, at }): DeletedSlide => ({
          id: slide.id,
          label: editedSlideLabel(slide),
          stain: editedSlideStain(slide),
          folder_name: slide.folderName,
          deleted_at: at,
        }),
      );
    return HttpResponse.json(rows);
  }),
];
