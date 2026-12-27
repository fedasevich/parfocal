import { HttpResponse, http, type RequestHandler } from "msw";
import {
  getCreateReviewTaskMockHandler,
  getGetProjectScopeOptionsMockHandler,
  getGetReviewTaskDefaultsMockHandler,
  getListAvailabilityMockHandler,
  getListProjectSlidesMockHandler,
  getListReviewerWorkloadMockHandler,
  getListStudyTemplateReviewDefaultsMockHandler,
  getListStudyTemplatesMockHandler,
} from "../generated/api.msw.ts";
import type {
  MemberAvailability,
  ProjectScopeOptions,
  ProjectSlide,
  ReviewerWorkload,
  ReviewTaskDefaults,
  ReviewTaskDetail,
  ScopeKindKey,
  StudyTemplateReviewDefaults,
  StudyTemplateSummary,
  TaskChange,
  TaskDraft,
  TaskReviewerCreate,
  TemplateReviewDefaults,
} from "../generated/api.ts";
import { setAnnotateBlindFirst } from "./annotate-task-listing.ts";
import { keepCountTask } from "./count-store.ts";
import {
  changeCountsAs,
  decisionSettingsFor,
  keepsAgreeAndDisagree,
  toDecisionSettings,
} from "./decision-settings.ts";
import { setAddMissed, setSentDisplay, taskDisplayFor } from "./display-settings.ts";
import {
  editedSlideLabel,
  editedSlideStain,
  isFolderDeleted,
  liveSlides,
} from "./folder-handlers.ts";
import { toAnnotateReviewTask } from "./project-handlers.ts";
import {
  folders,
  type PersonKey,
  people,
  projectByCode,
  projects,
  reviewTasks,
  slides,
} from "./scenario.ts";
import { reportBlocksOf } from "./scenario-admin.ts";
import { annotateStubTaskId, rt13 } from "./scenario-review.ts";
import {
  away,
  displayDefault,
  newTask,
  opinionForms,
  resultSetIdOf,
  rois,
  studyTemplates,
  taskReviewers,
  taskSlides,
  taskToday,
  unsureZones,
} from "./scenario-task.ts";
import { recordSentTask, tellAssigned } from "./sent-tasks.ts";
import { mergedStudyTemplates, studyTemplateHandlers } from "./study-template-store.ts";
import { noteTaskEdit } from "./task-activity-handlers.ts";
import { taskEditHandlers } from "./task-edit-handlers.ts";
import { kindSwitchOf, setKindSwitch } from "./task-kind.ts";
import { setOutlineOverlap } from "./task-outline-overlap.ts";
import { toReviewTaskDetail } from "./work-handlers.ts";

const isTaskProject = (projectId: string) =>
  projects.some(
    (project) =>
      project.code === newTask.project && (project.id === projectId || project.code === projectId),
  );

const folderOf = (slide: { project: string; folderName: string | null }) => {
  const found =
    slide.folderName === null
      ? undefined
      : folders.find(
          (item) =>
            !isFolderDeleted(item.id) &&
            item.project === slide.project &&
            item.label === slide.folderName,
        );
  return found === undefined ? null : { id: found.id, name: found.label };
};

const placedFolderOf = (slide: { id: string; folderName: string | null }) => {
  const live = slides.find((candidate) => candidate.id === slide.id);
  return folderOf({
    project: live?.project ?? "P07",
    folderName: live !== undefined ? live.folderName : slide.folderName,
  });
};

const liveLabelOf = (slide: { id: string; label: string }) => {
  const live = slides.find((candidate) => candidate.id === slide.id);
  return live !== undefined ? editedSlideLabel(live) : slide.label;
};

const liveStainOf = (slide: { id: string; stain: string }) => {
  const live = slides.find((candidate) => candidate.id === slide.id);
  return live !== undefined ? editedSlideStain(live) : slide.stain;
};

export const toProjectSlides = (projectId: string): ProjectSlide[] => {
  const code = projects.find((item) => item.id === projectId || item.code === projectId)?.code;
  const own = liveSlides().filter((slide) => slide.project === code);
  if (!isTaskProject(projectId))
    return own.map(
      (slide): ProjectSlide => ({
        id: slide.id,
        label: editedSlideLabel(slide),
        stain: editedSlideStain(slide),
        folder: folderOf(slide),
        result_set_ids: [],
      }),
    );
  const listed = taskSlides.map(
    (slide): ProjectSlide => ({
      id: slide.id,
      label: liveLabelOf(slide),
      stain: liveStainOf(slide),
      folder: placedFolderOf(slide),
      result_set_ids: slide.sets.map(resultSetIdOf),
      drawn_count: slide.drawn ?? 0,
    }),
  );
  const known = new Set(listed.map((slide) => slide.id));
  return [
    ...listed,
    ...own
      .filter((slide) => !known.has(slide.id))
      .map(
        (slide): ProjectSlide => ({
          id: slide.id,
          label: editedSlideLabel(slide),
          stain: editedSlideStain(slide),
          folder: folderOf(slide),
          result_set_ids: [],
        }),
      ),
  ];
};

export const toReviewTaskDefaults = (): ReviewTaskDefaults => ({
  code: newTask.code,
  task_id: newTask.id,
  names: (["cam", "sam"] as const).map((key) => ({
    result_set_id: resultSetIdOf(key),
    name: newTask.names[key],
  })),
  slide_ids: newTask.slideIds,
  result_set_id: resultSetIdOf(newTask.resultSet),
  reviewer_ids: newTask.reviewers.map((key) => people[key].id),
  due_on: newTask.dueOn,
  reminder_days: newTask.reminders,
  study_template_id: newTask.studyTemplate.id,
  today: taskToday,
});

export const toProjectScopeOptions = (): ProjectScopeOptions => ({
  rois,
  unsure_zones: unsureZones.map((zone) => ({
    key: zone.key,
    cells_per_slide: zone.cellsPerSlide,
  })),
});

export const toReviewerWorkload = (): ReviewerWorkload[] =>
  taskReviewers.map((item) => ({ user_id: people[item.key].id, open_tasks: item.openTasks }));

const scopeKeysOf = (kind: string): ScopeKindKey[] =>
  kind === "all-regions"
    ? ["regions"]
    : kind === "random-cells"
      ? ["cells"]
      : kind === "cells-below-score"
        ? ["low"]
        : kind === "unsure-zones"
          ? ["unsure"]
          : ["roi"];

const reviewDefaultsOfAdded = (): TemplateReviewDefaults[] =>
  listedStudyTemplates()
    .filter((template) => !studyTemplates.some((item) => item.id === template.id))
    .map((template) => ({
      template_id: template.id,
      scope_kinds: scopeKeysOf(template.presets.objects_to_check.kind),
      scope_options: {
        cells: 50,
        low: 0.6,
        rois: ["R1", "R2", "R3", "R4"],
        unsure_zones: ["Z1", "Z2", "Z3"],
      },
      decision: {
        kind: template.presets.decision?.style === "certainty" ? "certainty5" : "agree",
        agree_from: 4,
        disagree_to: 2,
      },
      display: { ...displayDefault, sets: { ...displayDefault.sets } },
      opinion_form: "default",
    }));

export const toStudyTemplateReviewDefaults = (): StudyTemplateReviewDefaults => ({
  templates: [
    ...studyTemplates.map((template) => ({
      template_id: template.id,
      scope_kinds: template.scope,
      scope_options: {
        cells: 50,
        low: 0.6,
        rois: ["R1", "R2", "R3", "R4"],
        unsure_zones: ["Z1", "Z2", "Z3"],
      },
      decision: { kind: template.decision, agree_from: 4, disagree_to: 2 },
      display: {
        ...displayDefault,
        sets: { ...displayDefault.sets },
        ...template.display,
      },
      opinion_form: template.form,
    })),
    ...reviewDefaultsOfAdded(),
  ],
  opinion_forms: opinionForms,
});

const scopeKindOf = (kinds: string[]) =>
  kinds.includes("regions")
    ? "all-regions"
    : kinds.includes("cells")
      ? "random-cells"
      : kinds.includes("low")
        ? "cells-below-score"
        : kinds.includes("unsure")
          ? "unsure-zones"
          : "inside-rois";

export const toStudyTemplates = (): StudyTemplateSummary[] =>
  studyTemplates.map((template) => ({
    id: template.id,
    name: template.name,
    study_kind: template.kind,
    blocks: reportBlocksOf(template.key),
    presets: {
      objects_to_check: { kind: scopeKindOf(template.scope) },
      blinding: template.blind,
      first_read: template.hide,
      start_mode: template.start,
      split: template.split,
      decision: toDecisionSettings({
        kind: template.decision === "certainty5" ? "certainty" : template.decision,
        question: null,
        agreeFrom: 4,
        disagreeTo: 2,
      }),
    },
    version: template.version,
    built_in: template.builtIn,
    retired_at: template.retired ? `${taskToday}T09:00:00+02:00` : null,
    created_at: "2026-09-01T09:00:00+02:00",
    version_created_at: "2026-10-01T09:00:00+02:00",
    task_count: template.used,
  }));

export const listedStudyTemplates = () => mergedStudyTemplates(toStudyTemplates());

export const toAvailability = (): MemberAvailability[] =>
  away.map((item) => ({
    user_id: people[item.key].id,
    status: "away",
    until: item.until,
    note: null,
  }));

const wholeSlide = { kind: "whole-slide", count: null, score: null } as const;

export const toCreatedTask = (projectId: string, draft: TaskDraft): ReviewTaskDetail => ({
  id: newTask.id,
  project_id: projectId,
  number: Number(newTask.code.slice(3)),
  code: newTask.code,
  name: draft.name,
  description: draft.description ?? null,
  kind: draft.kind ?? "review",
  classes: draft.kind === "annotate" ? [] : null,
  split: draft.split,
  scope: draft.scope ?? wholeSlide,
  scopes: [draft.scope ?? wholeSlide, ...(draft.extra_scopes ?? [])],
  only_inside: draft.only_inside ?? null,
  opinion_form_version: draft.opinion_form_version ?? 1,
  blinded: draft.blinded ?? true,
  ai_hidden_first_read: draft.ai_hidden_first_read ?? false,
  start_mode: draft.start_mode ?? "guided",
  due_on: draft.due_on ?? null,
  reminder_days: draft.reminder_days ?? [],
  study_template_id: draft.study_template_id ?? null,
  study_template_version: draft.study_template_version ?? null,
  analysis_template: projects.find((project) => project.id === projectId)?.template ?? "none",
  decision: {
    style: draft.decision?.style ?? "certainty",
    counts_as: draft.decision?.counts_as ?? ["disagree", "disagree", "unsure", "agree", "agree"],
    question: draft.decision?.question ?? null,
  },
  counts_as_changes: [],
  display: {
    ...(draft.display ?? taskDisplayFor(newTask.code)),
    add_missed: draft.add_missed ?? draft.display?.add_missed ?? true,
  },
  created_by_user_id: people.DH.id,
  created_at: `${newTask.sentOn}T14:30:00+02:00`,
  last_changed_at: `${newTask.sentOn}T14:30:00+02:00`,
  slide_count:
    draft.slide_ids?.length ||
    (draft.result_sets?.length ?? 0) + (draft.drawn_slide_ids?.length ?? 0),
  reviewer_count: draft.reviewer_ids.length,
  slides: (draft.slide_ids?.length
    ? draft.slide_ids
    : (draft.result_sets ?? []).map((set) => set.slide_id)
  ).map((slideId) => ({
    slide_id: slideId,
    result_set_id:
      draft.result_sets?.find((set) => set.slide_id === slideId)?.result_set_id ??
      (draft.drawn_slide_ids?.includes(slideId) ? `drawn-${slideId}` : null),
    reviewer_ids: draft.reviewer_ids,
  })),
});

const problem = (status: number, code: string, title: string) =>
  HttpResponse.json({ type: "about:blank", title, status, code }, { status });

const changeTask = http.patch<{ taskId: string }>(
  "*/api/review-tasks/:taskId",
  async ({ params, request }) => {
    if (params.taskId === annotateStubTaskId) {
      const change = (await request.json()) as TaskChange;
      if (change.blind_first != null) setAnnotateBlindFirst(change.blind_first);
      return HttpResponse.json({ ...toAnnotateReviewTask(), slides: [] });
    }
    const task = [...reviewTasks, rt13].find((candidate) => candidate.id === params.taskId);
    if (task === undefined) return undefined;
    const body = (await request.json()) as TaskChange;
    if (task.status === "signed" && body.due_on != null)
      return problem(409, "task-signed-off", "This task is signed off");
    if (task.status === "signed" && (body.scope != null || body.extra_scopes != null))
      return problem(
        409,
        "scope-signed-off",
        "A signed-off task keeps its scope. Reopen it with a reason to change it",
      );
    if (body.kind != null && body.kind !== (kindSwitchOf(task.id)?.kind ?? "review")) {
      const worked =
        task.status === "signed" || Object.values(task.progress).some((done) => (done ?? 0) > 0);
      if (worked)
        return problem(409, "task-type-locked", "The task type cannot change once work exists");
      setKindSwitch(task.id, {
        kind: body.kind,
        preset: body.preset ?? null,
        decision: body.decision ?? null,
        blindFirst: body.blind_first ?? false,
      });
      return HttpResponse.json(toReviewTaskDetail(task));
    }
    const changed = [
      body.name != null && body.name !== task.name ? "name" : null,
      body.description !== undefined && (body.description ?? "") !== (task.description ?? "")
        ? "description"
        : null,
      body.due_on != null && body.due_on !== task.dueOn ? "due_on" : null,
    ].filter((field) => field !== null);
    if (body.name != null) task.name = body.name;
    if (body.description !== undefined) task.description = body.description ?? "";
    noteTaskEdit(task.id, Date.now(), changed.join(","));
    if (body.due_on != null) task.dueOn = body.due_on;
    if (body.display?.add_missed != null) setAddMissed(task.code, body.display.add_missed);
    if (body.outline_overlap != null) {
      if (task.status === "signed")
        return problem(
          409,
          "outline-overlap-signed-off",
          "The outline overlap is locked at sign-off",
        );
      setOutlineOverlap(task.id, body.outline_overlap);
    }
    const after = body.decision?.counts_as;
    if (after === undefined || after === null) return HttpResponse.json(toReviewTaskDetail(task));
    if (task.status === "signed")
      return problem(409, "counts-as-signed-off", "Counts as cannot change after sign-off");
    if (!keepsAgreeAndDisagree(after))
      return problem(422, "counts-as-incomplete", "Counts as needs an agree and a disagree answer");
    if (decisionSettingsFor(task.code).style === "certainty")
      changeCountsAs(
        task.code,
        after,
        people[projectByCode(task.project).owner].id,
        new Date().toISOString(),
      );
    return HttpResponse.json(toReviewTaskDetail(task));
  },
);

const addReviewer = http.post<{ taskId: string }, TaskReviewerCreate>(
  "*/api/review-tasks/:taskId/reviewers",
  async ({ params, request }) => {
    const task = reviewTasks.find((candidate) => candidate.id === params.taskId);
    if (task === undefined) return undefined;
    if (task.status === "signed") return problem(409, "task-signed-off", "This task is signed off");
    const body = await request.json();
    const key = (Object.keys(people) as PersonKey[]).find(
      (candidate) => people[candidate].id === body.user_id,
    );
    if (key === undefined) return problem(400, "not-a-reviewer", "This person cannot review here");
    if (task.reviewers.includes(key))
      return problem(409, "already-reviews-slide", "This person already reviews these slides");
    task.reviewers.push(key);
    task.progress[key] = 0;
    return HttpResponse.json(toReviewTaskDetail(task), { status: 201 });
  },
);

export function taskHandlers(): RequestHandler[] {
  return [
    getListReviewerWorkloadMockHandler(() => toReviewerWorkload()),
    changeTask,
    addReviewer,
    ...taskEditHandlers(),
    getListStudyTemplatesMockHandler(() => listedStudyTemplates()),
    getListStudyTemplateReviewDefaultsMockHandler(() => toStudyTemplateReviewDefaults()),
    ...studyTemplateHandlers(toStudyTemplates),
    getListAvailabilityMockHandler(toAvailability()),
    getListProjectSlidesMockHandler(({ params }) => toProjectSlides(String(params.projectId))),
    getGetReviewTaskDefaultsMockHandler(() => toReviewTaskDefaults()),
    getGetProjectScopeOptionsMockHandler(() => toProjectScopeOptions()),
    getCreateReviewTaskMockHandler(async ({ request, params }) => {
      const draft = (await request.json()) as TaskDraft;
      const created = toCreatedTask(String(params["projectId"]), draft);
      if (draft.kind === "count") {
        const kept = keepCountTask(created, draft);
        tellAssigned(kept, draft);
        return kept;
      }
      setAddMissed(created.code, created.display.add_missed !== false);
      setSentDisplay(created.code, created.display);
      recordSentTask({ id: created.id, code: created.code, projectId: created.project_id }, draft);
      return created;
    }),
  ];
}
