import { delay, HttpResponse, http, type RequestHandler } from "msw";
import {
  getCreateAnnouncementMockHandler,
  getEndAnnouncementMockHandler,
  getGetNotificationCountsMockHandler,
  getGetReviewOrderMockHandler,
  getGetReviewTaskMockHandler,
  getGetReviewTaskStatesMockHandler,
  getListAnnouncementsMockHandler,
  getListDecisionNotesMockHandler,
  getListDecisionsMockHandler,
  getListMySlidesMockHandler,
  getListNotificationsMockHandler,
  getListProjectResultSetsMockHandler,
  getListTasksAssignedByMeMockHandler,
  getMarkNotificationsReadMockHandler,
  getSearchMockHandler,
} from "../generated/api.msw.ts";
import type {
  AnnouncementDraft,
  AssignedTask,
  InboxCounts,
  InboxItem,
  MarkRead,
  MyStatus,
  NotificationKind,
  ResultSet,
  ReviewTaskDetail,
  SearchHit,
  SlideRow,
  State,
  Target,
  TaskStates,
  TaskStatus,
} from "../generated/api.ts";
import { annotateBlindFirst } from "./annotate-task-listing.ts";
import {
  currentAnnouncements,
  endAnnouncement,
  postAnnouncement,
  resetAnnouncementBoard,
} from "./announcement-board.ts";
import { countTasksGivenBy } from "./count-task-handlers.ts";
import { countsAsChangesFor, decisionSettingsFor } from "./decision-settings.ts";
import { withoutDeleted } from "./deleted-result-sets.ts";
import { taskDisplayFor } from "./display-settings.ts";
import { editedSlideLabel, isFolderDeleted, isSlideDeleted } from "./folder-handlers.ts";
import { drawnPage } from "./page-flags.ts";
import { queueTaskView } from "./queue-scene.ts";
import { withEdits } from "./result-set-edit-log.ts";
import {
  decisionNotesOf,
  decisionsFor,
  hidesRt17SetsOnProject,
  reviewOrderFor,
  rt17SetId,
} from "./review-decisions.ts";
import {
  folders,
  myWorkSlideIds,
  notifications,
  type PersonKey,
  people,
  projectByCode,
  projects,
  type ResultSetKey,
  resultSets,
  reviewTasks,
  type ScenarioNotification,
  type ScenarioReviewTask,
  slideByIndex,
  slideReviews,
  slides,
} from "./scenario.ts";
import { assignedTo, toAnnouncement, toProjectRef } from "./scenario-handlers.ts";
import { annotateStubTaskId, rt13, rt18 } from "./scenario-review.ts";
import { type SentTask, sentTasks } from "./sent-tasks.ts";
import { annotateTaskClasses } from "./shared-layer-handlers.ts";
import { slidePageOf } from "./slide-pages.ts";
import { participantScopes, withParticipantSlides } from "./study-participant.ts";
import { lastChangeOf } from "./task-activity-handlers.ts";
import { checkOptionsOf, kindSwitchOf } from "./task-kind.ts";
import { outlineOverlapOf } from "./task-outline-overlap.ts";
import { slideEditsOf } from "./task-slide-edits.ts";
import { fakeView } from "./view.ts";

const taskByCode = (code: string): ScenarioReviewTask => {
  const task = reviewTasks.find((candidate) => candidate.code === code);
  if (task === undefined) throw new Error(`no scenario task ${code}`);
  return task;
};

const reviewerState = (done: number, assigned: number, signed: boolean): MyStatus => {
  if (signed) return "signed-off";
  if (done >= assigned) return "submitted";
  return done > 0 ? "in-review" : "not-started";
};

const ownerStatus = (task: ScenarioReviewTask): TaskStatus => {
  if (task.status === "signed") return "signed-off";
  if ((task.ownerView?.openDisagreements ?? 0) > 0) return "disagreements";
  const progress = Object.values(task.ownerView?.progress ?? task.progress);
  return progress.some((done) => (done ?? 0) > 0) ? "in-review" : "not-started";
};

export const toAssignedTask = (task: ScenarioReviewTask): AssignedTask => {
  const progress = task.ownerView?.progress ?? task.progress;
  const assigned = assignedTo(task);
  return {
    id: task.id,
    code: task.code,
    name: task.name,
    project: toProjectRef(projectByCode(task.project)),
    due_on: task.dueOn,
    status: ownerStatus(task),
    open_disagreements: task.ownerView?.openDisagreements ?? 0,
    reviewers: task.reviewers.map((key) => {
      const done = progress[key] ?? 0;
      return {
        user_id: people[key].id,
        slides_submitted: done,
        slides_assigned: assigned,
        state: reviewerState(done, assigned, task.status === "signed"),
      };
    }),
  };
};

const toSentAssignedTask = (task: SentTask): AssignedTask => ({
  id: task.id,
  code: task.code,
  name: task.name,
  project: toProjectRef(
    projects.find((item) => item.id === task.projectId) ?? projectByCode("P07"),
  ),
  due_on: task.dueOn,
  status: "not-started",
  open_disagreements: 0,
  reviewers: task.reviewerIds.map((userId) => ({
    user_id: userId,
    slides_submitted: 0,
    slides_assigned: 0,
    state: "not-started",
  })),
});

export const tasksAssignedBy = (viewer: PersonKey) => [
  ...reviewTasks
    .filter((task) => projectByCode(task.project).owner === viewer)
    .map(toAssignedTask)
    .sort((a, b) => order(a) - order(b)),
  ...countTasksGivenBy(viewer),
  ...(viewer === "DH" ? sentTasks.map(toSentAssignedTask) : []),
];

const order = (task: AssignedTask) =>
  reviewTasks.findIndex((candidate) => candidate.id === task.id);

const slideStatus = (row: { sets: unknown[]; reviews: unknown[] }): State => {
  if (row.sets.length === 0) return "uploaded";
  return row.reviews.length > 0 ? "in-review" : "ready";
};

export const toSlideRow = (slideId: string): SlideRow => {
  const slide = slides.find((candidate) => candidate.id === slideId);
  if (slide === undefined) throw new Error(`no scenario slide ${slideId}`);
  const project = projectByCode(slide.project);
  const reviews = slideReviews
    .filter((review) => slideByIndex(review.slide).id === slideId)
    .map((review) => {
      const task = taskByCode(review.task);
      return {
        task_id: task.id,
        task_code: task.code,
        user_id: people[review.by].id,
        state: review.state,
      };
    });
  const finished = reviews.every((review) => review.state === "submitted");
  const finishedReviews = (finished ? reviews : []).map((review, index) => ({
    task_code: review.task_code,
    task_name: taskByCode(review.task_code).name,
    user_id: review.user_id,
    submitted_at: `2026-10-${12 + index}T09:00:00Z`,
    decisions: { agree: 41 - index * 3, disagree: 5 + index * 2, unsure: 2 + index },
  }));
  const sets = slide.sets.map((key) => {
    const set = resultSets.find((candidate) => candidate.key === key);
    if (set === undefined) throw new Error(`no scenario result set ${key}`);
    return { id: set.id, name: `${set.name} ${set.version}`, status: "ready" as const };
  });
  const folderId =
    folders.find(
      (item) =>
        !isFolderDeleted(item.id) &&
        item.project === slide.project &&
        item.label === slide.folderName,
    )?.id ?? null;
  return {
    id: slide.id,
    label: editedSlideLabel(slide),
    project: toProjectRef(project),
    folder_id: folderId,
    folder_name: slide.folderName,
    result_sets: sets,
    reviews,
    finished_reviews: finishedReviews,
    status: slideStatus({ sets, reviews }),
    storage: "uploaded",
    created_at: "2026-10-12T09:00:00+02:00",
  };
};

const taskIdOf = (code: string) => taskByCode(code).id;

const appLink = (item: ScenarioNotification): string => {
  const p07 = projectByCode("P07");
  const a1 = slideByIndex(1);
  if (item.onDecision) {
    const object = encodeURIComponent(item.objectId ?? "");
    return `/projects/${p07.id}/slides/${a1.id}?task=${taskIdOf("RT-14")}&object=${object}&tab=comments&as=${item.to}`;
  }
  if (item.kind === "mention" || item.kind === "reply") {
    const object = encodeURIComponent(item.objectId ?? "");
    return `/tasks/${taskIdOf("RT-14")}/comments?slide=${a1.id}&thread=${object}`;
  }
  if (item.kind === "task-signed-off") return `/tasks/${taskIdOf("RT-09")}/evaluation`;
  if (item.kind === "task-assigned") return `/tasks/${taskIdOf("RT-14")}/guided?slide=${a1.id}`;
  if (item.kind === "workspace-access-asked") {
    return `/admin?section=people&request=${item.requestId ?? ""}`;
  }
  return `/projects/${p07.id}?tab=slides`;
};

const targetOf = (item: ScenarioNotification): Pick<InboxItem, "target_kind" | "target_id"> => {
  if (item.onDecision) return { target_kind: "decision", target_id: slideByIndex(1).id };
  if (item.kind === "mention" || item.kind === "reply") {
    return { target_kind: "thread", target_id: item.id };
  }
  if (item.kind === "task-assigned" || item.kind === "adjudication-requested") {
    return { target_kind: "task", target_id: taskIdOf("RT-14") };
  }
  if (item.kind === "task-signed-off") {
    return { target_kind: "evaluation", target_id: taskIdOf("RT-09") };
  }
  if (item.kind === "workspace-access-asked") {
    return { target_kind: "access-request", target_id: item.requestId ?? item.id };
  }
  return { target_kind: "job", target_id: item.id };
};

const openTargetOf = (item: ScenarioNotification): Target | null => {
  const project_id = projectByCode("P07").id;
  const slide_id = slideByIndex(1).id;
  const onSlide = { project_id, slide_id, task_id: taskIdOf("RT-14") };
  const origin = { route: "task" as const, project_id, task_id: taskIdOf("RT-14") };
  if (item.onDecision) {
    return { kind: "decision", ...onSlide, object_id: item.objectId ?? null, origin };
  }
  if (item.kind === "mention" || item.kind === "reply") {
    return { kind: "thread", ...onSlide, object_id: item.objectId ?? null, origin };
  }
  if (item.kind === "task-assigned") {
    return { kind: "task", project_id, task_id: taskIdOf("RT-14"), origin: { route: "my-work" } };
  }
  if (item.kind === "task-signed-off") {
    return { kind: "evaluation", project_id, task_id: taskIdOf("RT-09"), origin };
  }
  if (item.kind === "adjudication-requested") {
    return {
      kind: "task",
      project_id,
      task_id: taskIdOf("RT-14"),
      slide_id,
      origin: { route: "my-work" },
    };
  }
  if (item.kind === "workspace-access-asked") return null;
  return { kind: "project", project_id, origin: { route: "home" } };
};

const notificationTargetHandler = () =>
  http.get("*/api/me/notifications/:notificationId/target", ({ params }) => {
    const item = notifications.find(
      (candidate) => candidate.id === params.notificationId && candidate.to === fakeView().viewer,
    );
    if (item === undefined) {
      return HttpResponse.json({ status: 404, code: "target-gone" }, { status: 404 });
    }
    const target = openTargetOf(item);
    if (target === null) {
      return HttpResponse.json({ status: 409, code: "target-not-available" }, { status: 409 });
    }
    return HttpResponse.json(target);
  });

const notificationKinds = [
  "mention",
  "reply",
  "model-run-finished",
  "model-run-paused",
  "upload-done",
  "upload-refused",
  "task-signed-off",
  "task-assigned",
  "workspace-access-asked",
] as const satisfies readonly NotificationKind[];

const scopeOf = (task: ScenarioReviewTask): ReviewTaskDetail["scope"] => {
  if (task.scope === "random-cells") return { kind: task.scope, count: 50 };
  if (task.scope === "cells-below-score") return { kind: task.scope, score: 0.6 };
  return { kind: task.scope };
};

const resultSetOf = (key: ResultSetKey) => {
  const set = resultSets.find((candidate) => candidate.key === key);
  if (set === undefined) throw new Error(`no scenario result set ${key}`);
  return set;
};

const looseTaskSlides: Record<string, number[]> = { "RT-14": [4, 5] };

const peersHiddenFrom = (task: ScenarioReviewTask, position: number): boolean => {
  const viewer = fakeView().viewer;
  return (
    task.blinded && task.reviewers.includes(viewer) && position >= (task.progress[viewer] ?? 0)
  );
};

export const toReviewTaskDetail = (task: ScenarioReviewTask): ReviewTaskDetail => {
  const project = projectByCode(task.project);
  const projectSlides = slides.filter((slide) => slide.project === task.project);
  const lead = [
    ...projectSlides.slice(0, 2),
    ...(looseTaskSlides[task.code] ?? []).map(slideByIndex),
  ];
  const base = [...lead, ...projectSlides.filter((slide) => !lead.includes(slide))];
  const changed = slideEditsOf(task.id);
  const decided = Math.max(0, ...Object.values(task.progress).map((done) => done ?? 0));
  const decidedIds = new Set(base.slice(0, decided).map((slide) => slide.id));
  const unordered = [
    ...base.filter((slide) => !changed.removed.has(slide.id)),
    ...changed.added.flatMap((id) => slides.filter((slide) => slide.id === id)),
  ];
  const rank = (id: string) => {
    const found = changed.order.indexOf(id);
    return found === -1 ? Number.MAX_SAFE_INTEGER : found;
  };
  const own = changed.order.length
    ? [...unordered].sort((a, b) => rank(a.id) - rank(b.id))
    : unordered;
  const swapped = kindSwitchOf(task.id);
  const annotating = swapped?.kind === "annotate";
  const whole = { kind: "whole-slide", count: null, score: null } as const;
  return {
    id: task.id,
    project_id: project.id,
    number: Number(task.code.slice(3)),
    code: task.code,
    name: task.name,
    description: task.description ?? null,
    kind: swapped?.kind ?? "review",
    classes: annotating ? annotateTaskClasses : null,
    split: task.split === "even" ? "even" : "everyone",
    scope: annotating ? whole : scopeOf(task),
    scopes: annotating ? [whole] : participantScopes(task.id, [scopeOf(task)]),
    opinion_form_version: 1,
    blinded: task.blinded,
    ai_hidden_first_read: task.aiHiddenFirstRead ?? false,
    start_mode: "guided",
    due_on: task.dueOn,
    reminder_days: [2, 1],
    study_template_id: null,
    study_template_version: null,
    analysis_template: task.analysisTemplate ?? "none",
    decision: swapped?.decision ?? decisionSettingsFor(task.code),
    outline_overlap: outlineOverlapOf(task.id),
    counts_as_changes: countsAsChangesFor(task.code),
    display: taskDisplayFor(task.code),
    created_by_user_id: people[project.owner].id,
    created_at: `${task.sentOn}T09:00:00+02:00`,
    last_changed_at: lastChangeOf(task),
    slide_count: task.slides,
    reviewer_count: peersHiddenFrom(task, 0) ? 1 : task.reviewers.length,
    ...(annotating
      ? { check: checkOptionsOf(swapped.preset), blind_first: swapped.blindFirst }
      : {}),
    slides: own.map((slide, position) => ({
      slide_id: slide.id,
      result_set_id: resultSetOf(task.resultSet).id,
      reviewer_ids: peersHiddenFrom(task, position)
        ? [people[fakeView().viewer].id]
        : task.reviewers.map((key) => people[key].id),
      decision_count: decidedIds.has(slide.id) ? 1 : 0,
    })),
  };
};

const taskSlideId = (task: ScenarioReviewTask, index: number, own: string[]) =>
  own[index] ?? `${task.id.slice(0, 24)}${String(900000000000 + index).slice(-12)}`;

const annotateStubStates = (): TaskStates => ({
  task_id: annotateStubTaskId,
  signed_off_at: null,
  left_open: 0,
  slides: toReviewTaskDetail(rt13)
    .slides.slice(0, 2)
    .map((slide, index) => ({
      slide_id: slide.slide_id,
      state: index === 0 ? "submitted" : "assigned",
      reviewers: [
        {
          user_id: people.SM.id,
          state: index === 0 ? "submitted" : "assigned",
          submitted_at: index === 0 ? `${rt13.sentOn}T12:00:00+02:00` : null,
        },
      ],
    })),
});

export const reviewTaskDetailOf = (taskId: string): ReviewTaskDetail => {
  if (taskId === annotateStubTaskId) {
    return {
      ...toReviewTaskDetail(rt13),
      id: annotateStubTaskId,
      code: "AT-21",
      number: 21,
      name: "Expert annotation round",
      kind: "annotate",
      classes: annotateTaskClasses,
      scope: { kind: "whole-slide", count: null, score: null },
      scopes: [{ kind: "whole-slide", count: null, score: null }],
      blind_first: annotateBlindFirst(),
    };
  }
  const task = [...reviewTasks, rt18].find((candidate) => candidate.id === taskId);
  return toReviewTaskDetail(task ?? taskByCode("RT-14"));
};

export const toTaskStates = (seeded: ScenarioReviewTask): TaskStates => {
  const task = queueTaskView(seeded);
  const own = slides.filter((slide) => slide.project === task.project).map((slide) => slide.id);
  const signed = task.status === "signed";
  const reviewersOf = (index: number) =>
    task.split === "even" ? [task.reviewers[index % task.reviewers.length]] : task.reviewers;
  const seen = new Map<PersonKey, number>();
  return {
    task_id: task.id,
    signed_off_at: signed ? `${task.signedOn ?? task.dueOn}T16:00:00+02:00` : null,
    left_open: 0,
    whole: !Array.from({ length: task.slides }).some((_, index) => peersHiddenFrom(task, index)),
    slides: Array.from({ length: task.slides }, (_, index) => {
      const hidesPeers = peersHiddenFrom(task, index);
      const reviewers = reviewersOf(index).flatMap((key) => {
        if (key === undefined) return [];
        const position = seen.get(key) ?? 0;
        seen.set(key, position + 1);
        if (hidesPeers && key !== fakeView().viewer) return [];
        const submitted = position < (task.progress[key] ?? 0);
        const reviewerState: State = signed ? "signed-off" : submitted ? "submitted" : "assigned";
        return [
          {
            user_id: people[key].id,
            state: reviewerState,
            submitted_at: submitted ? `${task.sentOn}T12:00:00+02:00` : null,
          },
        ];
      });
      const done = reviewers.filter((reviewer) => reviewer.submitted_at !== null).length;
      const state: State = signed
        ? "signed-off"
        : done === reviewers.length
          ? "submitted"
          : done > 0
            ? "in-review"
            : "assigned";
      return { slide_id: taskSlideId(task, index, own), state, reviewers };
    }),
  };
};

export const projectResultSets = (projectId: string): ResultSet[] => {
  const project = projects.find((candidate) => candidate.id === projectId);
  if (project === undefined) return [];
  const used = new Set(
    reviewTasks.filter((task) => task.project === project.code).map((task) => task.resultSet),
  );
  const firstSlide = slides.find((slide) => slide.project === project.code);
  return resultSets
    .filter((set) => set.source !== "reviewed")
    .filter((set) => set.project === project.code || used.has(set.key))
    .map((set) => ({
      id: set.id,
      project_id: project.id,
      slide_id: firstSlide?.id ?? "",
      name: set.name,
      note: null,
      model_version: set.version,
      source: set.source === "run" ? "run" : "import",
      source_file: set.source === "imported" ? "tumor_009_camelyon.geojson" : null,
      produced_at: `${set.createdOn}T09:00:00+02:00`,
      status: "ready",
      error_code: null,
      cell_count: set.cells,
      region_count: set.regions,
      zone_count: 0,
      created_by_user_id: people[set.by].id,
      created_at: `${set.createdOn}T09:00:00+02:00`,
    }));
};

export function createInbox() {
  const read = new Set(notifications.filter((item) => item.read).map((item) => item.id));
  const mine = () => notifications.filter((item) => item.to === fakeView().viewer);

  const toItem = (item: ScenarioNotification): InboxItem => ({
    id: item.id,
    kind: item.kind,
    link: appLink(item),
    ...targetOf(item),
    payload: {
      actor_user_id: item.actor === null ? null : people[item.actor].id,
      title: item.title,
      detail: item.detail,
      quote: item.quote ?? null,
      object_id: item.objectId ?? null,
      slide_label: item.slideLabel ?? null,
      action: item.action,
      ...(item.kind === "task-assigned" ? { task_kind: item.taskKind ?? "review" } : {}),
    },
    ...(item.kind === "workspace-access-asked"
      ? { project_id: null, task_id: null }
      : {
          project_id: projectByCode("P07").id,
          task_id: item.kind === "task-signed-off" ? taskIdOf("RT-09") : taskIdOf("RT-14"),
        }),
    muted: false,
    read: read.has(item.id),
    read_at: read.has(item.id) ? item.createdAt : null,
    created_at: item.createdAt,
  });

  const list = (url: URL): { notifications: InboxItem[]; next_cursor: string | null } => {
    const kinds = url.searchParams.getAll("kind");
    const readParam = url.searchParams.get("read");
    const limit = Number(url.searchParams.get("limit") ?? "50");
    const start = Number(url.searchParams.get("cursor") ?? "0");
    const matching = mine()
      .map(toItem)
      .filter((item) => kinds.length === 0 || kinds.includes(item.kind))
      .filter((item) => readParam === null || String(item.read) === readParam)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const end = start + limit;
    return {
      notifications: matching.slice(start, end),
      next_cursor: end < matching.length ? String(end) : null,
    };
  };

  const counts = (): InboxCounts => {
    const items = mine().map(toItem);
    return {
      total: items.length,
      unread: items.filter((item) => !item.read).length,
      kinds: notificationKinds.map((kind) => ({
        kind,
        total: items.filter((item) => item.kind === kind).length,
        unread: items.filter((item) => item.kind === kind && !item.read).length,
      })),
      muted: 0,
      muted_unread: 0,
    };
  };

  const mark = (body: MarkRead) => {
    const before = read.size;
    for (const item of mine()) {
      const chosen =
        body.all === true ||
        (body.ids ?? []).includes(item.id) ||
        (body.kinds ?? []).includes(item.kind);
      if (chosen) read.add(item.id);
    }
    const unread = mine().filter((item) => !read.has(item.id)).length;
    return { marked: read.size - before, unread };
  };

  return { list, counts, mark };
}

const searchIndex = (): SearchHit[] => [
  ...projects.map((project) => ({
    kind: "project" as const,
    id: project.id,
    label: `${project.code} · ${project.name}`,
  })),
  ...folders.map((item) => ({
    kind: "folder" as const,
    id: item.id,
    label: item.label,
    project: toProjectRef(projectByCode(item.project)),
    folder_name: item.label,
  })),
  ...slides.map((slide) => ({
    kind: "slide" as const,
    id: slide.id,
    label: slide.folderName ? `${slide.folderName} ${slide.label}` : slide.label,
    project: toProjectRef(projectByCode(slide.project)),
    folder_name: slide.folderName,
    slide_id: slide.id,
  })),
  ...["T1", "T2", "T3", "T4", "T5", "T1·C145", "T2·C145"].map((objectId) => ({
    kind: "object" as const,
    id: `P07/S26-04812/A1/${objectId}`,
    label: `${objectId} on A1`,
    project: toProjectRef(projectByCode("P07")),
    folder_name: "S26-04812",
    slide_id: slideByIndex(1).id,
    object_id: objectId,
  })),
  ...Object.values(people).map((person) => ({
    kind: "person" as const,
    id: person.id,
    label: person.name,
  })),
];

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const pathOf = (hit: SearchHit): string =>
  hit.kind === "object"
    ? hit.id
    : [hit.project?.code, hit.folder_name, hit.label].filter(Boolean).join("/");

const scopeKinds: Record<string, SearchHit["kind"][]> = {
  projects: ["project"],
  folders: ["folder"],
  slides: ["slide"],
  objects: ["object"],
  people: ["person"],
};

const objectToken = /^(?:T\d+[·.-])?[TCRZMAN]\d+[a-z]*[+⁺]?$/i;

const canonicalObject = (token: string): string =>
  token.toUpperCase().replace(/^(T\d+)[.-]/, "$1·");

const knownObjects: Record<number, readonly string[]> = {
  1: ["T1", "T2", "T3", "T4", "T5", "C145", "C1394", "T1·C145", "T2·C145", "T2·C1394", "R1", "T1+"],
  5: ["C1", "C3"],
};

const taskOfSlide: Record<number, string> = { 5: annotateStubTaskId };

const exactObjectHits = (query: string, slideId: string | null): SearchHit[] => {
  const words = query
    .trim()
    .split(/[\s/]+/)
    .filter(Boolean);
  const token = words.at(-1);
  if (token === undefined || !objectToken.test(token)) return [];
  const object = canonicalObject(token);
  const slideWords = words.slice(0, -1).map(fold);
  return Object.entries(knownObjects).flatMap(([index, objects]) => {
    const slide = slideByIndex(Number(index));
    const elsewhere = slideId !== null && slide.id !== slideId && slideWords.length === 0;
    if (!objects.includes(object) || elsewhere) return [];
    const where = fold([slide.project, slide.folderName, slide.label].filter(Boolean).join(" "));
    if (!slideWords.every((word) => where.includes(word))) return [];
    const task = taskOfSlide[Number(index)];
    return [
      {
        kind: "object" as const,
        id: `${slide.project}/${slide.folderName}/${slide.label}/${object}`,
        label: `${object} on ${slide.label}`,
        project: toProjectRef(projectByCode(slide.project)),
        folder_name: slide.folderName,
        slide_id: slide.id,
        object_id: object,
        ...(task === undefined ? {} : { task_id: task }),
      },
    ];
  });
};

export const searchScenario = (
  query: string,
  scope = "all",
  slideId: string | null = null,
): SearchHit[] => {
  const kinds = scopeKinds[scope];
  const tokens = fold(query.trim()).split(/\s+/).filter(Boolean);
  if (tokens.join("").length < 2) return [];
  const exact = kinds && !kinds.includes("object") ? [] : exactObjectHits(query, slideId);
  const fuzzy = searchIndex().filter((hit) => {
    if (kinds && !kinds.includes(hit.kind)) return false;
    if (slideId !== null && hit.kind === "object" && hit.slide_id !== slideId) return false;
    const haystack = fold(`${hit.label} ${pathOf(hit)}`);
    return tokens.every((token) => haystack.includes(token));
  });
  const seen = new Set(exact.map((hit) => `${hit.slide_id}/${hit.object_id}`));
  return [...exact, ...fuzzy.filter((hit) => !seen.has(`${hit.slide_id}/${hit.object_id}`))].slice(
    0,
    kinds ? 20 : 8,
  );
};

export const reviewOrderOf = reviewOrderFor;

export const decisionsOf = decisionsFor;

let bulkSlideCount = 0;
let searchDelayMs = 0;

export function setFakeSearchDelay(ms: number): void {
  searchDelayMs = Math.max(0, Math.floor(ms));
}

export function setFakeBulkSlides(count: number): void {
  bulkSlideCount = Math.max(0, Math.floor(count));
}

const padded = (value: number, width: number) => String(value).padStart(width, "0");

export const bulkSlidesAsked = () => bulkSlideCount;

export const bulkSlideRows = (base: SlideRow[], count: number): SlideRow[] =>
  base.length === 0
    ? []
    : Array.from({ length: count }, (_, index) => {
        const like = base[index % base.length] as SlideRow;
        const number = padded(index + 1, 5);
        return {
          ...like,
          id: `00000000-0000-4000-8019-${padded(index + 1, 12)}`,
          label: `bulk_${number}`,
          folder_id:
            like.folder_id === null ? null : `00000000-0000-4000-8020-${padded(index + 1, 12)}`,
          folder_name: like.folder_name === null ? null : `B-${number}`,
        };
      });

export function workHandlers(): RequestHandler[] {
  const inbox = createInbox();
  resetAnnouncementBoard();
  return [
    getListTasksAssignedByMeMockHandler(() => tasksAssignedBy(fakeView().viewer)),
    getListMySlidesMockHandler(({ request }) => {
      const params = new URL(request.url).searchParams;
      const query = fold(params.get("q") ?? "");
      const project = params.get("project_id");
      const status = params.get("status");
      const resultSet = params.get("result_set");
      const reviewer = params.get("reviewer_id");
      const storage = params.get("storage");
      const scenarioRows = myWorkSlideIds.filter((id) => !isSlideDeleted(id)).map(toSlideRow);
      const rows = withParticipantSlides(
        [...scenarioRows, ...bulkSlideRows(scenarioRows, bulkSlideCount)],
        toSlideRow,
      );
      return slidePageOf(
        rows.filter(
          (row) =>
            fold(`${row.folder_name ?? ""} ${row.label}`).includes(query.trim()) &&
            (project === null || row.project.id === project) &&
            (status === null || row.status === status) &&
            (resultSet === null || row.result_sets.some((set) => set.name === resultSet)) &&
            (reviewer === null || row.reviews.some((review) => review.user_id === reviewer)) &&
            (storage === null || row.storage === storage),
        ),
        request,
      );
    }),
    getGetReviewTaskMockHandler(({ params, request }) => ({
      ...reviewTaskDetailOf(String(params.taskId)),
      drawn: drawnPage(request),
    })),
    getGetReviewTaskStatesMockHandler(({ params }) => {
      if (params.taskId === annotateStubTaskId) return annotateStubStates();
      const task = [...reviewTasks, rt18].find((candidate) => candidate.id === params.taskId);
      return task
        ? toTaskStates(task)
        : { task_id: String(params.taskId), signed_off_at: null, slides: [], left_open: 0 };
    }),
    getListProjectResultSetsMockHandler(({ params, request }) => {
      const sets = projectResultSets(String(params.projectId));
      return withEdits(
        withoutDeleted(
          hidesRt17SetsOnProject(request) ? sets.filter((set) => set.id !== rt17SetId()) : sets,
        ),
      );
    }),
    getListNotificationsMockHandler(({ request }) => inbox.list(new URL(request.url))),
    getGetNotificationCountsMockHandler(() => inbox.counts()),
    notificationTargetHandler(),
    getMarkNotificationsReadMockHandler(async ({ request }) =>
      inbox.mark((await request.json()) as MarkRead),
    ),
    getSearchMockHandler(async ({ request }) => {
      if (searchDelayMs > 0) await delay(searchDelayMs);
      const params = new URL(request.url).searchParams;
      const query = params.get("q") ?? "";
      return {
        query,
        hits: searchScenario(query, params.get("scope") ?? "all", params.get("slide_id")),
      };
    }),
    getListAnnouncementsMockHandler(() => currentAnnouncements().map(toAnnouncement)),
    getCreateAnnouncementMockHandler(async ({ request }) => {
      const draft = (await request.json()) as AnnouncementDraft;
      return toAnnouncement(
        postAnnouncement({
          kind: draft.kind,
          text: draft.text.trim(),
          endsAt: draft.ends_at ?? null,
          createdBy: people[fakeView().viewer].id,
        }),
      );
    }),
    getEndAnnouncementMockHandler(({ request }) => {
      const id = new URL(request.url).pathname.split("/").at(-2) ?? "";
      const ended = endAnnouncement(id);
      if (ended === undefined) throw new Error(`No announcement ${id}`);
      return toAnnouncement(ended);
    }),
    getGetReviewOrderMockHandler(({ params, request }) => {
      const query = new URL(request.url).searchParams;
      return reviewOrderOf(
        String(params.taskId),
        String(params.slideId),
        Number(query.get("offset") ?? 0),
        Number(query.get("limit") ?? 1000),
      );
    }),
    getListDecisionsMockHandler(({ params }) =>
      decisionsOf(String(params.taskId), String(params.slideId)),
    ),
    getListDecisionNotesMockHandler(({ params }) =>
      decisionNotesOf(String(params.taskId), String(params.slideId)),
    ),
  ];
}
