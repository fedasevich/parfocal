import { HttpResponse, http, type RequestHandler } from "msw";
import { textFor } from "../drawn-wording.ts";
import {
  getAddReviewObjectMockHandler,
  getClearDecisionBatchMockHandler,
  getClearDecisionMockHandler,
  getClearReviewEditMockHandler,
  getCreateThreadMockHandler,
  getCreateThreadOnSlideMockHandler,
  getDeleteThreadMockHandler,
  getDeleteThreadOnSlideMockHandler,
  getGetOpinionMockHandler,
  getGetReviewedLayerMockHandler,
  getGetSlideAgreementMockHandler,
  getGetSlideNeighboursMockHandler,
  getGetTaskDisplayMockHandler,
  getGetThreadMockHandler,
  getGetThreadOnSlideMockHandler,
  getListMentionableMembersMockHandler,
  getListMentionableMembersOnSlideMockHandler,
  getListProjectClassesMockHandler,
  getListReviewEditHistoryMockHandler,
  getListReviewObjectsMockHandler,
  getListSlideThreadsMockHandler,
  getListThreadCommentsMockHandler,
  getListThreadsMockHandler,
  getListThreadsOnSlideMockHandler,
  getMergeReviewObjectsMockHandler,
  getMoveThreadMockHandler,
  getMoveThreadOnSlideMockHandler,
  getReopenThreadMockHandler,
  getReopenThreadOnSlideMockHandler,
  getReplyToThreadMockHandler,
  getReplyToThreadOnSlideMockHandler,
  getResolveThreadMockHandler,
  getResolveThreadOnSlideMockHandler,
  getSaveDecisionBatchMockHandler,
  getSaveDecisionMockHandler,
  getSaveReviewEditMockHandler,
  getSplitReviewObjectMockHandler,
  getSubmitFirstReadMockHandler,
  getSubmitSlideReviewMockHandler,
} from "../generated/api.msw.ts";
import type {
  AddedDraft,
  Annotation,
  DecisionBatch,
  DecisionClearBatch,
  EditDraft,
  Mentionable,
  MergeDraft,
  Message,
  MessageCreate,
  Neighbours,
  Opinion,
  OpinionChange,
  PinMove,
  ProjectClass,
  ReviewDecision,
  ReviewDecisionDraft,
  ReviewEdit,
  ReviewObjects,
  SlideAgreement,
  SlideThread,
  SlideThreadCreate,
  SplitDraft,
  TaskDisplay,
  TaskStates,
  Thread,
  ThreadComment,
  ThreadCreate,
  ThreadDetail,
} from "../generated/api.ts";
import { addedOn, addObject } from "./added-objects.ts";
import { annotateBlindFirst } from "./annotate-task-listing.ts";
import { setClassesHandler } from "./class-handlers.ts";
import { countedAs, decisionSettingsFor } from "./decision-settings.ts";
import { displayChoiceHandlers, presetInForce } from "./display-choices.ts";
import { cellBytes, fakeSetCells } from "./fake-set-cells.ts";
import { keptClasses } from "./kept-classes.ts";
import { drawnPage, pageHas } from "./page-flags.ts";
import { toResultSetDetail } from "./project-handlers.ts";
import { isSentBack, liveRow } from "./queue-scene.ts";
import { regionMeasurementHandlers } from "./region-measurements.ts";
import {
  decisionsFor,
  editHistoryFor,
  firstReadOf,
  firstReadOpen,
  hidesResultSetFrom,
  objectsOn,
  outdatedEdit,
  recordFirstRead,
  rememberDecision,
  rememberEdit,
  rememberMerge,
  rememberSplit,
  reviewedLayerFor,
  reviewedSlide,
  reviewsA1,
} from "./review-decisions.ts";
import {
  people,
  projectByCode,
  projects,
  reviewTasks,
  slideByIndex,
  slideReviews,
  slides,
  threads,
} from "./scenario.ts";
import { queueKey } from "./scenario-adjudication.ts";
import {
  addedByLenka,
  agreementWithSimona,
  annotateStubTaskId,
  lenkaOpinion,
  opinionQuestions,
  reviewObjects,
  rt13,
  rt16,
  rt17,
  sentinelClasses,
  slideOrder,
  taskDisplay,
  visibleComments,
} from "./scenario-review.ts";
import {
  annotateTaskClasses,
  annotateTaskSlides,
  fakeRunSetIds,
  toSharedAiObjects,
} from "./shared-layer-handlers.ts";
import { isSlideSubmitted, markSlideReopened, markSlideSubmitted } from "./submitted-slides.ts";
import { fakeView } from "./view.ts";
import { fakeViewerIssue } from "./viewer-scene.ts";
import { toReviewTaskDetail, toTaskStates } from "./work-handlers.ts";

const annotateWithdrawnAt = "2026-10-16T09:30:00Z";

const viewerPerson = () => people[fakeView().viewer];

const annotateOtherExpert = () => (fakeView().viewer === "TB" ? people.SM : people.TB);

const taskById = (taskId: string) =>
  [...reviewTasks, rt16, rt17].find((task) => task.id === taskId);

const fakeSlideSize = { width: 1024, height: 768 };

const slideSummary = (slideId: string) => {
  const slide = slides.find((candidate) => candidate.id === slideId) ?? reviewedSlide;
  return {
    label: slide.label,
    folder_name: slide.folderName,
    stain: slide.stain,
    width: fakeSlideSize.width,
    height: fakeSlideSize.height,
  };
};

export { drawnPage };

const customFormPage = (request: Request) => pageHas(request, "form=custom");

const blankFormPage = (request: Request) => pageHas(request, "answers=none");

export const drawnTools = ["hand", "smart-select"] as const;

const mergedInto = (taskId: string, slideId: string, object: string) =>
  reviewedLayerFor(taskId, slideId).edits.find((edit) => edit.object === object)?.merged_into ??
  null;

export const pointCellsKey = "parfocal.fake.point-cells";

const outlineShown = ({ kind, outline }: { kind: string; outline?: number[] }) => {
  if (outline === undefined) return null;
  const points = kind === "cell" && postedSession()?.getItem(pointCellsKey) === "1";
  return points ? outline.slice(0, 2) : outline;
};

export const toReviewObjects = (taskId: string, slideId: string, drawn = false): ReviewObjects => ({
  task_id: taskId,
  slide_id: slideId,
  slide: slideSummary(slideId),
  objects: objectsOn(taskId, slideId).map((item, index) => ({
    ...(drawn && item.kind === "region"
      ? {
          drawn: true,
          drawn_by_user_id: people.LM.id,
          tool: drawnTools[index % drawnTools.length],
        }
      : {}),
    object: item.object,
    kind: item.kind,
    number: index + 1,
    class_name: item.className,
    score: drawn && item.kind === "region" ? 0 : item.score,
    size_mm: item.sizeMm,
    other_class: item.otherClass,
    probabilities: item.probabilities ?? null,
    detector_score: item.detectorScore,
    foreground: item.foreground,
    outline: outlineShown(item),
    merged_into: mergedInto(taskId, slideId, item.object),
  })),
  added:
    taskId === rt17.id
      ? addedOn(taskId, slideId).map(listedAdded)
      : [
          ...(reviewsA1(taskId, slideId) ? addedByLenka : []),
          ...addedOn(taskId, slideId).map(listedAdded),
        ],
});

const outlineOfAdded = (geometry: Annotation["geometry"]): number[] | null => {
  if (geometry["type"] !== "Polygon") return null;
  const [ring = []] = geometry["coordinates"] as number[][][];
  return ring.slice(0, -1).flatMap((point) => [point[0] ?? 0, point[1] ?? 0]);
};

const listedAdded = (item: Annotation) => ({
  object: item.code,
  note: null,
  outline: outlineOfAdded(item.geometry),
});

export const toTaskDisplay = (taskId: string): TaskDisplay => {
  const task = taskById(taskId);
  const display = taskDisplay[task?.code ?? ""] ?? { locks: [], presets: [] };
  return {
    task_id: taskId,
    task_code: task?.code ?? "",
    locks: display.locks.map((lock) => ({
      ...lock,
      value: lock.setting === "order" ? "ai" : "hidden",
    })),
    presets: display.presets,
  };
};

const postedKey = "parfocal.fake.posted-threads";

export const rejectOutlinesKey = "parfocal.fake.reject-outlines";

type PostedStore = { threads: Thread[]; comments: ThreadComment[] };

const postedSession = (): Storage | null =>
  typeof sessionStorage === "undefined" ? null : sessionStorage;

const readPosted = (): PostedStore => {
  const stored = postedSession()?.getItem(postedKey);
  return stored === null || stored === undefined
    ? { threads: [], comments: [] }
    : (JSON.parse(stored) as PostedStore);
};

const kept = readPosted();
const postedThreads: Thread[] = kept.threads;
const postedComments: ThreadComment[] = kept.comments;

const keepPosted = () =>
  postedSession()?.setItem(
    postedKey,
    JSON.stringify({ threads: postedThreads, comments: postedComments }),
  );

const resolution = new Map<string, { at: string; by: string } | null>();
const removedThreads = new Set<string>();

export const resetFakeThreads = () => {
  postedThreads.length = 0;
  postedComments.length = 0;
  postedSession()?.removeItem(postedKey);
  resolution.clear();
  removedThreads.clear();
};

export const toSlideThreads = (slideId: string): SlideThread[] =>
  threads
    .filter((item) => slideByIndex(item.slide).id === slideId)
    .map((item) => ({
      id: item.id,
      slide_id: slideId,
      task_id: reviewTasks.find((task) => task.code === item.task)?.id ?? null,
      anchor: item.anchor,
      replies: item.replies,
      resolved: !item.open,
    }));

export const toThreadComments = (threadId: string): ThreadComment[] => {
  const posted = postedComments.filter((item) => item.thread_id === threadId);
  const thread = threads.find((item) => item.id === threadId);
  if (thread === undefined) return posted;
  const task = [...reviewTasks, rt16, rt17].find((item) => item.code === thread.task);
  const researcher = projectByCode(task?.project ?? "P07").owner;
  const seeded = visibleComments(fakeView().viewer, task?.blinded ?? false, researcher)
    .filter((item) => item.anchor === thread.anchor)
    .map(
      (item): ThreadComment => ({
        id: item.id,
        thread_id: threadId,
        author_id: people[item.by].id,
        author_is_researcher: item.by === researcher,
        text: item.text,
        reply_to: item.replyTo,
        created_at: item.at,
      }),
    );
  return [...seeded, ...posted];
};

const withResolution = (thread: Thread): Thread => {
  const changed = resolution.get(thread.id);
  if (changed === undefined) return thread;
  return { ...thread, resolved_at: changed?.at ?? null, resolved_by: changed?.by ?? null };
};

const findThread = (taskId: string, slideId: string, threadId: string) =>
  toThreads(taskId, slideId, null).find((item) => item.id === threadId);

const toMessage = (comment: ThreadComment): Message => ({
  id: comment.id,
  author_id: comment.author_id,
  body: comment.text,
  mentions: [],
  created_at: comment.created_at,
});

const detailOf = (taskId: string, slideId: string, threadId: string): ThreadDetail => {
  const thread = findThread(taskId, slideId, threadId);
  if (thread === undefined) throw new Error(`The fake has no thread ${threadId}`);
  return toThreadDetail(thread);
};

const toThreadDetail = (thread: Thread): ThreadDetail => {
  const messages = toThreadComments(thread.id).map(toMessage);
  return {
    ...thread,
    message_count: messages.length || thread.message_count,
    last_message_at: messages.at(-1)?.created_at ?? thread.last_message_at,
    messages,
  };
};

const postThread = (
  projectId: string,
  taskId: string | null,
  slideId: string,
  body: ThreadCreate,
): ThreadDetail => {
  const viewer = people[fakeView().viewer];
  const id = crypto.randomUUID();
  const at = new Date().toISOString();
  const message = {
    id: crypto.randomUUID(),
    author_id: viewer.id,
    body: body.body,
    mentions: [],
    created_at: at,
  };
  const thread: Thread = {
    id,
    project_id: projectId,
    task_id: taskId,
    slide_id: slideId,
    title: body.title,
    anchor: body.anchor,
    created_by: viewer.id,
    created_at: at,
    resolved_at: null,
    resolved_by: null,
    message_count: 1,
    last_message_at: at,
  };
  postedThreads.push(thread);
  postedComments.push({
    id: message.id,
    thread_id: id,
    author_id: viewer.id,
    author_is_researcher: false,
    text: body.body,
    reply_to: null,
    created_at: at,
  });
  keepPosted();
  return { ...thread, messages: [message] };
};

const postReply = (threadId: string, body: MessageCreate): Message => {
  const comment: ThreadComment = {
    id: crypto.randomUUID(),
    thread_id: threadId,
    author_id: people[fakeView().viewer].id,
    author_is_researcher: false,
    text: body.body,
    reply_to: null,
    created_at: new Date().toISOString(),
  };
  postedComments.push(comment);
  keepPosted();
  return toMessage(comment);
};

const movePosted = (threadId: string, body: PinMove) => {
  const posted = postedThreads.find((item) => item.id === threadId);
  if (posted !== undefined) posted.anchor = { ...posted.anchor, geometry: body.geometry };
  keepPosted();
};

const openForViewer = (task: (typeof reviewTasks)[number], slideId: string) => {
  const viewer = fakeView().viewer;
  const review = slideReviews.find(
    (item) =>
      item.task === task.code && item.by === viewer && slideByIndex(item.slide).id === slideId,
  );
  if (review !== undefined) return review.state !== "submitted";
  return toTaskStates(task).slides.some(
    (slide) =>
      slide.slide_id === slideId &&
      slide.reviewers.some(
        (reviewer) => reviewer.user_id === people[viewer].id && reviewer.submitted_at === null,
      ),
  );
};

const blindedTaskOn = (projectId: string, slideId: string) =>
  reviewTasks
    .filter((task) => task.blinded && projectByCode(task.project).id === projectId)
    .some((task) => openForViewer(task, slideId));

const seesSlideAuthor = (projectId: string, slideId: string) => {
  const viewer = fakeView().viewer;
  if (!blindedTaskOn(projectId, slideId)) return () => true;
  const researcher = projects.find((project) => project.id === projectId)?.owner;
  const open = new Set([viewer, researcher].map((key) => (key ? people[key].id : "")));
  return (author: string) => open.has(author);
};

export const toTasklessThreads = (
  projectId: string,
  slideId: string,
  resolved: boolean | null,
): Thread[] => {
  const sees = seesSlideAuthor(projectId, slideId);
  return postedThreads
    .filter(
      (item) => item.task_id === null && item.project_id === projectId && item.slide_id === slideId,
    )
    .filter((item) => !removedThreads.has(item.id) && sees(item.created_by))
    .map(withResolution)
    .filter((item) => resolved === null || (item.resolved_at === null) === !resolved);
};

const tasklessDetail = (threadId: string): ThreadDetail => {
  const thread = postedThreads.find((item) => item.id === threadId && item.task_id === null);
  const sees = thread && seesSlideAuthor(thread.project_id, thread.slide_id);
  if (thread === undefined || removedThreads.has(threadId) || !sees?.(thread.created_by)) {
    throw new Error(`The fake has no slide thread ${threadId}`);
  }
  const detail = toThreadDetail(withResolution(thread));
  return { ...detail, messages: detail.messages.filter((message) => sees(message.author_id)) };
};

const tasklessThreadHandlers = () => [
  getListThreadsOnSlideMockHandler(({ params, request }) => {
    const asked = new URL(request.url).searchParams.get("resolved");
    return toTasklessThreads(
      String(params["projectId"]),
      String(params["slideId"]),
      asked === null ? null : asked === "true",
    );
  }),
  getCreateThreadOnSlideMockHandler(async ({ params, request }) => {
    const body = (await request.json()) as SlideThreadCreate;
    return postThread(
      String(params["projectId"]),
      body.task_id ?? null,
      String(params["slideId"]),
      body,
    );
  }),
  getReplyToThreadOnSlideMockHandler(async ({ params, request }) =>
    postReply(String(params["threadId"]), (await request.json()) as MessageCreate),
  ),
  getResolveThreadOnSlideMockHandler(({ params }) => {
    const threadId = String(params["threadId"]);
    resolution.set(threadId, { at: new Date().toISOString(), by: people[fakeView().viewer].id });
    return tasklessDetail(threadId);
  }),
  getReopenThreadOnSlideMockHandler(({ params }) => {
    const threadId = String(params["threadId"]);
    resolution.set(threadId, null);
    return tasklessDetail(threadId);
  }),
  getMoveThreadOnSlideMockHandler(async ({ params, request }) => {
    const threadId = String(params["threadId"]);
    movePosted(threadId, (await request.json()) as PinMove);
    return tasklessDetail(threadId);
  }),
  getDeleteThreadOnSlideMockHandler(({ params }) => {
    removedThreads.add(String(params["threadId"]));
  }),
  getGetThreadOnSlideMockHandler(({ params }) => tasklessDetail(String(params["threadId"]))),
  getListMentionableMembersOnSlideMockHandler(() => []),
];

export const toThreads = (taskId: string, slideId: string, resolved: boolean | null): Thread[] => {
  const task = taskById(taskId);
  const posted = postedThreads
    .filter((item) => item.task_id === taskId && item.slide_id === slideId)
    .map((item) => ({
      ...item,
      message_count: postedComments.filter((comment) => comment.thread_id === item.id).length,
    }));
  const project = projectByCode(task?.project ?? "P07");
  const seeded: Thread[] = threads
    .filter(
      (item) =>
        task !== undefined && item.task === task.code && slideByIndex(item.slide).id === slideId,
    )
    .map((item) => ({
      id: item.id,
      project_id: project.id,
      task_id: taskId,
      slide_id: slideId,
      title: item.title,
      anchor: {
        kind: item.anchor.endsWith("⁺") ? "roi" : "object",
        object_id: item.anchor,
        geometry: null,
        offset: null,
      },
      created_by: people[item.by].id,
      created_at: item.at,
      resolved_at: item.open ? null : item.last,
      resolved_by: item.open ? null : people[item.by].id,
      message_count: item.replies + 1,
      last_message_at: item.last,
    }));
  return [...seeded, ...posted]
    .filter((item) => !removedThreads.has(item.id))
    .map(withResolution)
    .filter((item) => resolved === null || (item.resolved_at === null) === !resolved);
};

export const toMentionable = (taskId: string): Mentionable[] => {
  const task = taskById(taskId);
  const viewer = fakeView().viewer;
  const researcher = projectByCode(task?.project ?? "P07").owner;
  const blindedFromPeers = (task?.blinded ?? false) && viewer !== researcher;
  return Object.values(people)
    .filter((person) => person.key !== viewer)
    .filter((person) => !blindedFromPeers || person.key === researcher)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((person) => ({
      user_id: person.id,
      display_name: person.name,
      initials: person.key,
      avatar_colour: person.colour,
    }));
};

export const toSlideAgreement = (taskId: string, slideId: string): SlideAgreement => ({
  task_id: taskId,
  slide_id: slideId,
  with_user_id: reviewsA1(taskId, slideId) ? people[agreementWithSimona.with].id : null,
  agree: reviewsA1(taskId, slideId) ? agreementWithSimona.agree : 0,
  total: reviewsA1(taskId, slideId) ? agreementWithSimona.total : 0,
});

const savedOpinions = new Map<string, Record<string, unknown>>();
const opinionVersions = new Map<string, number>();

const firstReadQuestions: Opinion["questions"] = [
  {
    key: "findings",
    label: "What do you see on this slide?",
    kind: "choice",
    options: ["Tumor present", "No tumor", "Cannot tell"],
    required: true,
    asked: "first-read",
  },
  ...opinionQuestions.map((question) => ({ ...question, asked: "aided" as const })),
];

const customQuestions: Opinion["questions"] = [
  {
    key: "missed",
    label: "Does the AI miss any tumor on this slide?",
    kind: "yesno",
    required: true,
    asked: "aided",
  },
  { key: "comment", label: "Comment", kind: "text", max_length: 2000 },
];

const formOf = (taskId: string, custom: boolean) =>
  custom ? customQuestions : taskId === rt17.id ? firstReadQuestions : opinionQuestions;

const problem = (status: number, code: string, title: string, extra: object = {}) =>
  HttpResponse.json(
    { type: "about:blank", title, status, code, ...extra },
    { status, headers: { "content-type": "application/problem+json" } },
  );

const unansweredInFirstRead = (taskId: string, slideId: string) => {
  const { answers } = toOpinion(taskId, slideId);
  return (formOf(taskId, false) as Opinion["questions"])
    .filter((question) => question.required && question.asked !== "aided")
    .filter((question) => (answers[question.key] ?? "") === "")
    .map((question) => question.key);
};

type EditPath = { taskId: string; slideId: string; objectId: string };

const changedElsewhere = (
  { taskId, slideId }: Omit<EditPath, "objectId">,
  object: string,
  version: number | null | undefined,
) => {
  const current = outdatedEdit(taskId, slideId, object, version);
  if (current === undefined) return undefined;
  return HttpResponse.json(
    {
      type: "about:blank",
      title: "You changed this object somewhere else since it was loaded",
      status: 409,
      code: "review-edit-changed",
      detail: `${object} was changed since this page read it`,
      current,
    },
    { status: 409, headers: { "content-type": "application/problem+json" } },
  );
};

const editPath = "*/api/review-tasks/:taskId/slides/:slideId/edits/:objectId";

const outdatedEditHandlers = [
  http.put<EditPath>(editPath, async ({ params, request }) => {
    const { version } = (await request.clone().json()) as EditDraft;
    return changedElsewhere(params, params.objectId, version);
  }),
  http.delete<EditPath>(editPath, ({ params, request }) => {
    const kept = reviewedLayerFor(params.taskId, params.slideId).edits;
    if (!kept.some((edit) => edit.object === params.objectId)) return undefined;
    const version = Number(new URL(request.url).searchParams.get("version") ?? 0);
    return changedElsewhere(params, params.objectId, version);
  }),
  http.post<EditPath>(`${editPath}/split`, async ({ params, request }) => {
    const { version } = (await request.clone().json()) as SplitDraft;
    return changedElsewhere(params, params.objectId, version);
  }),
  http.post<Omit<EditPath, "objectId">>(
    "*/api/review-tasks/:taskId/slides/:slideId/merges",
    async ({ params, request }) => {
      const { objects, versions = {} } = (await request.clone().json()) as MergeDraft;
      for (const object of objects) {
        const refused = changedElsewhere(params, object, versions[object]);
        if (refused !== undefined) return refused;
      }
      return undefined;
    },
  ),
];

export const toOpinion = (
  taskId = "",
  slideId = "",
  drawn = false,
  custom = false,
  blank = false,
): Opinion => ({
  reviewer_id: people[fakeView().viewer].id,
  form_version: 1,
  questions: formOf(taskId, custom).map((question) => ({
    ...question,
    label: textFor(question.label, drawn),
  })),
  answers: Object.fromEntries(
    Object.entries({
      ...(fakeView().viewer === "LM" && taskId !== rt17.id && !blank ? lenkaOpinion : {}),
      ...savedOpinions.get(`${taskId}/${slideId}`),
    }).filter(([, value]) => value !== null),
  ),
  version: String(opinionVersions.get(`${taskId}/${slideId}`) ?? 0),
  draft: !isSlideSubmitted(taskId, slideId, fakeView().viewer),
  read: "single",
  updated_at: "2026-10-15T10:52:00+02:00",
});

export const toProjectClasses = (projectId: string): ProjectClass[] =>
  keptClasses(projectId) ??
  (projects.find((item) => item.id === projectId)?.taxonomy === "No classes"
    ? []
    : sentinelClasses
  ).map((item) => ({
    id: `${projectId}-class-${item.key}`,
    key: item.key,
    name: item.name,
    colour: item.colour,
  }));

const slideRef = (slide: (typeof slides)[number]) => ({
  id: slide.id,
  label: slide.label,
  folder_name: slide.folderName,
});

export const toNeighbours = (slideId: string): Neighbours => {
  const current = slides.find((slide) => slide.id === slideId) ?? reviewedSlide;
  const ownSlides = slides.filter((slide) => slide.project === current.project);
  const at = ownSlides.indexOf(current);
  const previous = ownSlides[at - 1];
  const next = ownSlides[at + 1];
  const position = current.id === reviewedSlide.id ? slideOrder.position : slideOrder.position + 1;
  return {
    current: slideRef(current),
    previous: previous ? slideRef(previous) : null,
    next: next ? slideRef(next) : null,
    position,
    total: slideOrder.total,
    at_end: position === slideOrder.total,
  };
};

const submittedStates = (taskId: string, slideId: string): TaskStates => ({
  task_id: taskId,
  signed_off_at: null,
  left_open: 0,
  slides: [
    {
      slide_id: slideId,
      state: "submitted",
      reviewers: [
        { user_id: people.LM.id, state: "submitted", submitted_at: "2026-10-15T10:58:00+02:00" },
      ],
    },
  ],
});

const fakeSetRegions = [
  {
    number: 1,
    kind: "region",
    class_index: 0,
    score: 0.92,
    outline: [40, 40, 400, 40, 400, 300, 40, 300],
  },
  {
    number: 2,
    kind: "region",
    class_index: 1,
    score: 0.61,
    outline: [500, 120, 760, 120, 700, 420],
  },
];

const insideBox = (outline: readonly number[], query: URLSearchParams) => {
  const edge = (name: string, fallback: number) => {
    const value = query.get(name);
    return value === null ? fallback : Number(value);
  };
  const xs = outline.filter((_, index) => index % 2 === 0);
  const ys = outline.filter((_, index) => index % 2 === 1);
  return (
    Math.max(...xs) >= edge("left", -Infinity) &&
    Math.min(...xs) <= edge("right", Infinity) &&
    Math.max(...ys) >= edge("top", -Infinity) &&
    Math.min(...ys) <= edge("bottom", Infinity)
  );
};

const aiHidden = () =>
  problem(403, "ai-hidden", "The AI stays hidden on this slide until you record your first read");

const outsideTask = (taskId: string, slideId: string) => {
  const task = reviewTasks.find((item) => item.id === taskId);
  const slide = slides.find((item) => item.id === slideId);
  return task !== undefined && slide !== undefined && slide.project !== task.project;
};

export function reviewHandlers(): RequestHandler[] {
  return [
    http.get<{ taskId: string; slideId: string }>(
      "*/api/review-tasks/:taskId/slides/:slideId/objects",
      ({ params }) =>
        outsideTask(params.taskId, params.slideId)
          ? problem(404, "not-found", "Task slide not found")
          : undefined,
    ),
    getListReviewObjectsMockHandler(({ params, request }) =>
      toReviewObjects(String(params.taskId), String(params.slideId), drawnPage(request)),
    ),
    getGetTaskDisplayMockHandler(({ params }) => toTaskDisplay(String(params.taskId))),
    getListThreadCommentsMockHandler(({ params }) => toThreadComments(String(params.threadId))),
    getListSlideThreadsMockHandler(({ params }) => toSlideThreads(String(params.slideId))),
    getGetSlideAgreementMockHandler(({ params }) =>
      toSlideAgreement(String(params.taskId), String(params.slideId)),
    ),
    ...displayChoiceHandlers((taskId) => taskById(taskId)?.code ?? ""),
    http.get<{ resultSetId: string }>("*/api/result-sets/:resultSetId", ({ params, request }) => {
      if (hidesResultSetFrom(request, params.resultSetId)) return aiHidden();
      const detail = toResultSetDetail(params.resultSetId);
      return detail === undefined ? undefined : HttpResponse.json(detail);
    }),
    http.get<{ resultSetId: string }>(
      "*/api/result-sets/:resultSetId/cell-summary",
      async ({ params, request }) =>
        hidesResultSetFrom(request, params.resultSetId)
          ? aiHidden()
          : cellBytes(await fakeSetCells.summary(), "cell-summary"),
    ),
    http.get<{ resultSetId: string; chunk: string }>(
      "*/api/result-sets/:resultSetId/cell-chunks/:chunk",
      async ({ params, request }) =>
        hidesResultSetFrom(request, params.resultSetId)
          ? aiHidden()
          : cellBytes(await fakeSetCells.chunk(Number(params.chunk)), "cell-chunk"),
    ),
    http.get<{ resultSetId: string }>(
      "*/api/result-sets/:resultSetId/regions",
      ({ params, request }) =>
        hidesResultSetFrom(request, params.resultSetId)
          ? aiHidden()
          : HttpResponse.json({
              regions: fakeSetRegions.filter((region) =>
                insideBox(region.outline, new URL(request.url).searchParams),
              ),
              truncated: false,
            }),
    ),
    ...regionMeasurementHandlers(),
    http.get<{ taskId: string }>("*/api/review-tasks/:taskId", ({ params, request }) => {
      if (params.taskId === annotateStubTaskId)
        return HttpResponse.json({
          ...toReviewTaskDetail(rt13),
          id: annotateStubTaskId,
          kind: "annotate",
          classes: annotateTaskClasses,
          slide_count: 2,
          reviewer_count: 1,
          blind_first: annotateBlindFirst(),
          ...(fakeViewerIssue() === "withdrawn"
            ? {
                withdrawn_at: annotateWithdrawnAt,
                withdrawn_by_user_id: toReviewTaskDetail(rt13).created_by_user_id,
              }
            : {}),
          slides: [annotateTaskSlides.withResults, annotateTaskSlides.byHand].map((slideId) => ({
            slide_id: slideId,
            result_set_id: toSharedAiObjects(annotateStubTaskId, slideId).result_set_id,
            run_set_ids: fakeRunSetIds(annotateStubTaskId, slideId),
            reviewer_ids: [
              fakeViewerIssue() === "unassigned" ? annotateOtherExpert().id : viewerPerson().id,
            ],
          })),
        });
      const extra = [rt13, rt16, rt17].find((task) => task.id === params.taskId);
      return extra
        ? HttpResponse.json({ ...toReviewTaskDetail(extra), drawn: drawnPage(request) })
        : undefined;
    }),
    http.get<{ taskId: string }>("*/api/review-tasks/:taskId/states", ({ params }) =>
      params.taskId === rt13.id ? HttpResponse.json(toTaskStates(rt13)) : undefined,
    ),
    getGetOpinionMockHandler(({ params, request }) =>
      toOpinion(
        String(params["taskId"]),
        String(params["slideId"]),
        drawnPage(request),
        customFormPage(request),
        blankFormPage(request),
      ),
    ),
    http.put<{ taskId: string; slideId: string }>(
      "*/api/review-tasks/:taskId/slides/:slideId/opinion",
      async ({ request, params }) => {
        const { taskId, slideId } = params;
        const change = (await request.json()) as OpinionChange;
        const key = `${taskId}/${slideId}`;
        const current = String(opinionVersions.get(key) ?? 0);
        if (change.version != null && change.version !== current) {
          return problem(
            409,
            "opinion-changed",
            "The opinion changed since you loaded it. Reload to see the latest answers",
          );
        }
        opinionVersions.set(key, Number(current) + 1);
        const kept = { ...savedOpinions.get(key) };
        for (const [question, value] of Object.entries(change.answers)) kept[question] = value;
        savedOpinions.set(key, kept);
        return HttpResponse.json(toOpinion(taskId, slideId));
      },
    ),
    http.get<{ taskId: string; slideId: string }>(
      "*/api/review-tasks/:taskId/slides/:slideId/first-read",
      ({ params }) => {
        const recorded = firstReadOf(params.taskId, params.slideId);
        return recorded === undefined
          ? problem(404, "first-read-missing", "No first read is recorded")
          : HttpResponse.json(recorded);
      },
    ),
    http.post<{ taskId: string; slideId: string }>(
      "*/api/review-tasks/:taskId/slides/:slideId/first-read",
      ({ params }) => {
        if (firstReadOf(params.taskId, params.slideId) !== undefined) return undefined;
        const unanswered = unansweredInFirstRead(params.taskId, params.slideId);
        return unanswered.length === 0
          ? undefined
          : problem(409, "review-not-done", "Answer the required questions first", {
              current: { open_objects: [], unanswered_questions: unanswered },
            });
      },
    ),
    getSubmitFirstReadMockHandler(({ params }) => {
      const taskId = String(params["taskId"]);
      const slideId = String(params["slideId"]);
      return (
        firstReadOf(taskId, slideId) ??
        recordFirstRead(taskId, slideId, people[fakeView().viewer].id, {
          ...savedOpinions.get(`${taskId}/${slideId}`),
        })
      );
    }),
    getAddReviewObjectMockHandler(async ({ request, params }) =>
      addObject(
        String(params["taskId"]),
        String(params["slideId"]),
        (await request.json()) as AddedDraft,
      ),
    ),
    getListThreadsMockHandler(({ params, request }) => {
      const asked = new URL(request.url).searchParams.get("resolved");
      return toThreads(
        String(params["taskId"]),
        String(params["slideId"]),
        asked === null ? null : asked === "true",
      );
    }),
    getCreateThreadMockHandler(async ({ params, request }) => {
      const body = (await request.json()) as ThreadCreate;
      const task = taskById(String(params["taskId"]));
      return postThread(
        projectByCode(task?.project ?? "P07").id,
        String(params["taskId"]),
        String(params["slideId"]),
        body,
      );
    }),
    getReplyToThreadMockHandler(async ({ params, request }) =>
      postReply(String(params["threadId"]), (await request.json()) as MessageCreate),
    ),
    getResolveThreadMockHandler(({ params }) => {
      const threadId = String(params["threadId"]);
      resolution.set(threadId, {
        at: new Date().toISOString(),
        by: people[fakeView().viewer].id,
      });
      return detailOf(String(params["taskId"]), String(params["slideId"]), threadId);
    }),
    getReopenThreadMockHandler(({ params }) => {
      const threadId = String(params["threadId"]);
      resolution.set(threadId, null);
      return detailOf(String(params["taskId"]), String(params["slideId"]), threadId);
    }),
    getMoveThreadMockHandler(async ({ params, request }) => {
      const threadId = String(params["threadId"]);
      movePosted(threadId, (await request.json()) as PinMove);
      return detailOf(String(params["taskId"]), String(params["slideId"]), threadId);
    }),
    getDeleteThreadMockHandler(({ params }) => {
      removedThreads.add(String(params["threadId"]));
    }),
    ...tasklessThreadHandlers(),
    getListMentionableMembersMockHandler(({ params }) => toMentionable(String(params["taskId"]))),
    getGetThreadMockHandler(({ params }) =>
      detailOf(String(params["taskId"]), String(params["slideId"]), String(params["threadId"])),
    ),
    getListProjectClassesMockHandler(({ params }) => toProjectClasses(String(params["projectId"]))),
    setClassesHandler(toProjectClasses),
    getGetSlideNeighboursMockHandler(({ params }) => toNeighbours(String(params["slideId"]))),
    http.put<{ taskId: string; slideId: string; objectId: string }>(
      "*/api/review-tasks/:taskId/slides/:slideId/decisions/:objectId",
      ({ params }) =>
        slideLockedForObject(params.taskId, params.slideId, params.objectId) ??
        (firstReadOpen(params.taskId, params.slideId)
          ? problem(409, "first-read-open", "Record your first read before you judge the AI")
          : undefined),
    ),
    ...lockedWrites(),
    getSaveDecisionMockHandler(async ({ request, params }) => {
      const body = (await request.json()) as ReviewDecisionDraft;
      const taskId = String(params["taskId"]);
      const slideId = String(params["slideId"]);
      const saved = fakeDecision(taskId, String(params["objectId"]), body);
      const label = slides.find((candidate) => candidate.id === slideId)?.label;
      if (label !== undefined && isSentBack(label, saved.object)) {
        liveRow(queueKey({ slideLabel: label, object: saved.object })).state = "open";
      }
      rememberDecision(taskId, slideId, saved.object, saved);
      return saved;
    }),
    http.post<{ taskId: string; slideId: string }>(
      "*/api/review-tasks/:taskId/slides/:slideId/decisions/batch",
      ({ params }) =>
        slideLocked(params.taskId, params.slideId) ??
        (firstReadOpen(params.taskId, params.slideId)
          ? problem(409, "first-read-open", "Record your first read before you judge the AI")
          : undefined),
    ),
    getSaveDecisionBatchMockHandler(async ({ request, params }) => {
      const batch = (await request.json()) as DecisionBatch;
      const taskId = String(params["taskId"]);
      const slideId = String(params["slideId"]);
      const decided = new Set(decisionsFor(taskId, slideId).map((item) => item.object));
      const saved = batch.decisions
        .filter((item) => !decided.has(item.object))
        .map(({ object, ...draft }) => fakeDecision(taskId, object, draft));
      for (const item of saved) rememberDecision(taskId, slideId, item.object, item);
      return saved;
    }),
    getClearDecisionBatchMockHandler(async ({ request, params }) => {
      const batch = (await request.json()) as DecisionClearBatch;
      for (const object of batch.objects) {
        rememberDecision(String(params["taskId"]), String(params["slideId"]), object, null);
      }
    }),
    getClearDecisionMockHandler(({ params }) => {
      rememberDecision(
        String(params["taskId"]),
        String(params["slideId"]),
        String(params["objectId"]),
        null,
      );
    }),
    http.put("*/api/review-tasks/:taskId/slides/:slideId/edits/:objectId", async ({ request }) => {
      if (postedSession()?.getItem(rejectOutlinesKey) !== "1") return undefined;
      const draft = (await request.clone().json()) as EditDraft;
      if (!draft.geometry) return undefined;
      return HttpResponse.json(
        {
          type: "about:blank",
          title: "A shape is not valid",
          status: 400,
          code: "invalid-shape",
          detail: "The shape is not valid: Self-intersection",
        },
        { status: 400, headers: { "content-type": "application/problem+json" } },
      );
    }),
    ...outdatedEditHandlers,
    getSaveReviewEditMockHandler(async ({ request, params }) => {
      const draft = (await request.json()) as EditDraft;
      const saved = rememberEdit(
        String(params["taskId"]),
        String(params["slideId"]),
        String(params["objectId"]),
        draft,
      );
      if (saved.edit === undefined) throw new Error("edit was not kept");
      return { ...saved.edit, versions: saved.versions };
    }),
    getSplitReviewObjectMockHandler(async ({ request, params }) => {
      const draft = (await request.json()) as SplitDraft;
      return rememberSplit(
        String(params["taskId"]),
        String(params["slideId"]),
        String(params["objectId"]),
        draft.parts.map((part) => part.geometry as unknown as ReviewEdit["geometry"]),
      );
    }),
    getMergeReviewObjectsMockHandler(async ({ request, params }) => {
      const draft = (await request.json()) as MergeDraft;
      const kept = rememberMerge(
        String(params["taskId"]),
        String(params["slideId"]),
        draft.objects,
        draft.geometry as unknown as ReviewEdit["geometry"],
      );
      if (kept === undefined) throw new Error("merge was not kept");
      return kept;
    }),
    getClearReviewEditMockHandler(({ params, request }) => {
      const [taskId, slideId, objectId] = [
        String(params["taskId"]),
        String(params["slideId"]),
        String(params["objectId"]),
      ];
      const keeps = new URL(request.url).searchParams.get("keep_class") === "true";
      const classId = keeps
        ? reviewedLayerFor(taskId, slideId).edits.find((edit) => edit.object === objectId)?.class_id
        : null;
      const { versions } = rememberEdit(
        taskId,
        slideId,
        objectId,
        classId ? { class_id: classId } : null,
      );
      return { versions };
    }),
    getGetReviewedLayerMockHandler(({ params }) =>
      reviewedLayerFor(String(params["taskId"]), String(params["slideId"])),
    ),
    getListReviewEditHistoryMockHandler(({ params }) => {
      const [taskId, slideId, objectId] = [
        String(params["taskId"]),
        String(params["slideId"]),
        String(params["objectId"]),
      ];
      const listed = objectsOn(taskId, slideId).find((item) => item.object === objectId);
      return editHistoryFor(taskId, slideId, objectId, listed?.outline);
    }),
    http.post<{ taskId: string; slideId: string }>(
      "*/api/review-tasks/:taskId/slides/:slideId/submit",
      ({ params }) =>
        firstReadOpen(params.taskId, params.slideId)
          ? problem(409, "first-read-needed", "Record your first read before you submit")
          : undefined,
    ),
    getSubmitSlideReviewMockHandler(({ params }) => {
      markSlideSubmitted(String(params["taskId"]), String(params["slideId"]), fakeView().viewer);
      return submittedStates(String(params["taskId"]), String(params["slideId"]));
    }),
  ];
}

const slideLocked = (taskId: string, slideId: string) =>
  isSlideSubmitted(taskId, slideId, fakeView().viewer)
    ? problem(
        409,
        "already-submitted",
        "This slide is submitted. Reopen it to change your decisions",
      )
    : undefined;

const slideLockedForObject = (taskId: string, slideId: string, objectId: string) => {
  const label = slides.find((candidate) => candidate.id === slideId)?.label;
  return label !== undefined && isSentBack(label, objectId)
    ? undefined
    : slideLocked(taskId, slideId);
};

type SlideParams = { taskId: string; slideId: string };

const lockedWrites = () => [
  http.delete<SlideParams>(
    "*/api/review-tasks/:taskId/slides/:slideId/decisions/:objectId",
    ({ params }) => slideLocked(params.taskId, params.slideId),
  ),
  http.post<SlideParams>(
    "*/api/review-tasks/:taskId/slides/:slideId/decisions/batch-clear",
    ({ params }) => slideLocked(params.taskId, params.slideId),
  ),
  http.put<SlideParams>(
    "*/api/review-tasks/:taskId/slides/:slideId/skips/:objectId",
    ({ params }) => slideLocked(params.taskId, params.slideId),
  ),
  http.delete<SlideParams>(
    "*/api/review-tasks/:taskId/slides/:slideId/skips/:objectId",
    ({ params }) => slideLocked(params.taskId, params.slideId),
  ),
  http.post<SlideParams>("*/api/review-tasks/:taskId/slides/:slideId/reopen", ({ params }) => {
    markSlideReopened(params.taskId, params.slideId, fakeView().viewer);
    return undefined;
  }),
];

function fakeDecision(taskId: string, objectId: string, body: ReviewDecisionDraft): ReviewDecision {
  const index = reviewObjects.findIndex((item) => item.object === objectId);
  const settings = decisionSettingsFor(taskById(taskId)?.code ?? "RT-14");
  const answer = body.answer ?? body.value ?? "unsure";
  const aiClass = sentinelClasses.find((item) => item.name === reviewObjects[index]?.className);
  const saved = {
    object: objectId,
    kind:
      reviewObjects[index]?.kind === "cell" || body.ai_class_id != null
        ? ("cell" as const)
        : ("region" as const),
    number: index + 1,
    style: settings.style,
    answer,
    answer_class_id: body.answer_class_id ?? null,
    value: countedAs(settings, answer, body.answer_class_id, aiClass?.key),
    reasons: body.reasons ?? [],
    reason_class_id: body.reason_class_id ?? null,
    note: body.note ?? null,
    ai_class_id: body.ai_class_id ?? null,
    ai_score: body.ai_score ?? null,
    preset: presetInForce(taskId),
    updated_at: "2026-10-15T10:52:00+02:00",
  };
  return saved;
}
