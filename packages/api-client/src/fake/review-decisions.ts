import type {
  DecisionNote,
  EditDraft,
  FirstRead,
  ReviewDecision,
  ReviewEdit,
  ReviewEditVersion,
  ReviewedLayer,
  ReviewOrder,
  SavedReviewEdit,
} from "../generated/api.ts";
import { addedOn, marksOn } from "./added-objects.ts";
import { people, resultSets, reviewTasks, slideByIndex } from "./scenario.ts";
import {
  lenkaDecisionsInReview,
  nextSlideFacts,
  outlinedCells,
  outlinedObjects,
  placedReviewObjects,
  reviewDecisionTimes,
  reviewObjects,
  rt16,
  rt17,
} from "./scenario-review.ts";
import { taskSlides } from "./scenario-task.ts";
import { annotateStoredOrder } from "./shared-layer-handlers.ts";
import { participantSignsOut } from "./study-participant.ts";
import { fakeView } from "./view.ts";

export const reviewedSlide = slideByIndex(1);

const isA1 = (taskId: string, slideId: string) => {
  const task = [...reviewTasks, rt16].find((candidate) => candidate.id === taskId);
  return (
    (task?.code === "RT-14" || task?.code === "RT-16" || task?.code === "RT-09") &&
    slideId === reviewedSlide.id
  );
};

export const reviewsA1 = (taskId: string, slideId: string) =>
  isA1(taskId, slideId) && fakeView().viewer === "LM";

const looksAtA1 = (taskId: string, slideId: string) =>
  isA1(taskId, slideId) && fakeView().viewer === "DH";

const nextSlide = slideByIndex(2);

const reviewsNext = (taskId: string, slideId: string) =>
  slideId === nextSlide.id && reviewsA1(taskId, reviewedSlide.id);

export const outlinedSlide = slideByIndex(4);

const reviewsOutlined = (taskId: string, slideId: string) =>
  slideId === outlinedSlide.id && reviewsA1(taskId, reviewedSlide.id);

export const outlinedCellsSlide = slideByIndex(8);

const reviewsOutlinedCells = (taskId: string, slideId: string) =>
  slideId === outlinedCellsSlide.id && reviewsA1(taskId, reviewedSlide.id);

const cellSampleSize = () =>
  (globalThis as { __parfocalFake?: { cellSample?: number } }).__parfocalFake?.cellSample;

const sampledCellStep = 60;

function sampledCells<T extends { object: string; outline?: number[] }>(cells: readonly T[]) {
  const size = cellSampleSize();
  if (size === undefined || cells.length === 0) return cells;
  return Array.from({ length: size }, (_, index) => {
    const base = cells[index % cells.length] as T;
    const shift = Math.floor(index / cells.length) * sampledCellStep;
    return {
      ...base,
      object: `C${index + 1}`,
      ...(base.outline === undefined
        ? {}
        : { outline: base.outline.map((value, at) => (at % 2 === 0 ? value + shift : value)) }),
    };
  });
}

const firstReads = new Map<string, FirstRead>();

const firstReadKey = (taskId: string, slideId: string) => `${taskId}/${slideId}`;

const readsFirst = (taskId: string, slideId: string) =>
  taskId === rt17.id && slideId === reviewedSlide.id && fakeView().viewer === "LM";

export const firstReadOpen = (taskId: string, slideId: string) =>
  taskId === rt17.id && !firstReads.has(firstReadKey(taskId, slideId));

const rt17Slides = () =>
  taskSlides.filter((slide) => slide.sets.some((key) => key === rt17.resultSet));

export const aiHiddenOnSlide = (slideId: string) =>
  rt17.reviewers.includes(fakeView().viewer) &&
  rt17Slides().some((slide) => slide.id === slideId) &&
  firstReadOpen(rt17.id, slideId);

const inRt17Page = (request: Request) =>
  request.referrer.includes(rt17.id) || request.headers.get("referer")?.includes(rt17.id) === true;

export const hidesRt17Sets = (request: Request, slideId: string) =>
  inRt17Page(request) && aiHiddenOnSlide(slideId);

export const hidesRt17SetsOnProject = (request: Request) =>
  inRt17Page(request) && rt17Slides().some((slide) => aiHiddenOnSlide(slide.id));

export const rt17SetId = () => resultSets.find((set) => set.key === rt17.resultSet)?.id;

export const aiHiddenForResultSet = (resultSetId: string) => {
  const set = resultSets.find((candidate) => candidate.id === resultSetId);
  return (
    set !== undefined &&
    rt17Slides().some(
      (slide) => slide.sets.some((key) => key === set.key) && aiHiddenOnSlide(slide.id),
    )
  );
};

export const hidesResultSetFrom = (request: Request, resultSetId: string) =>
  inRt17Page(request) && aiHiddenForResultSet(resultSetId);

export const firstReadOf = (taskId: string, slideId: string) =>
  firstReads.get(firstReadKey(taskId, slideId));

export const recordFirstRead = (
  taskId: string,
  slideId: string,
  reviewerId: string,
  answers: Record<string, unknown>,
): FirstRead => {
  const recorded: FirstRead = {
    reviewer_id: reviewerId,
    recorded_at: new Date().toISOString(),
    form_version: 1,
    answers: structuredClone(answers),
    added: structuredClone(addedOn(taskId, slideId)),
  };
  firstReads.set(firstReadKey(taskId, slideId), recorded);
  return recorded;
};

export const objectsOn = (taskId: string, slideId: string) => {
  if (taskId === rt17.id && firstReadOpen(taskId, slideId)) return [];
  if (readsFirst(taskId, slideId)) return reviewObjects;
  if (reviewsA1(taskId, slideId) || looksAtA1(taskId, slideId)) return placedReviewObjects;
  if (reviewsOutlined(taskId, slideId)) return outlinedObjects;
  if (reviewsOutlinedCells(taskId, slideId)) return sampledCells(outlinedCells);
  if (reviewsNext(taskId, slideId)) {
    return reviewObjects.filter(
      (item, index) => item.kind === "cell" || index < nextSlideFacts.regions,
    );
  }
  return [];
};

export const reviewOrderFor = (
  taskId: string,
  slideId: string,
  offset = 0,
  limit = 1000,
): ReviewOrder => {
  const annotated = annotateStoredOrder(taskId, slideId);
  if (annotated !== null) {
    return {
      task_id: taskId,
      slide_id: slideId,
      total: annotated.length,
      offset,
      objects: annotated.slice(offset, offset + limit),
    };
  }
  const objects = objectsOn(taskId, slideId);
  return {
    task_id: taskId,
    slide_id: slideId,
    total: objects.length,
    offset: 0,
    objects: objects.map((item, index) => ({
      object: item.object,
      kind: item.kind,
      number: index + 1,
    })),
  };
};

const savedDecisions = new Map<string, Map<string, ReviewDecision | null>>();

const savedKey = (taskId: string, slideId: string) => `${taskId}/${slideId}`;

export const rememberDecision = (
  taskId: string,
  slideId: string,
  object: string,
  decision: ReviewDecision | null,
) => {
  const key = savedKey(taskId, slideId);
  const kept = savedDecisions.get(key) ?? new Map<string, ReviewDecision | null>();
  kept.set(object, decision);
  savedDecisions.set(key, kept);
};

export const savedNoteOf = (taskId: string, slideId: string, object: string): string | null =>
  savedDecisions.get(savedKey(taskId, slideId))?.get(object)?.note ?? null;

const answeredForParticipant = (taskId: string, slideId: string): ReviewDecision[] =>
  objectsOn(taskId, slideId).map((item, index) => ({
    object: item.object,
    kind: item.kind,
    number: index + 1,
    style: "agree",
    answer: "agree",
    answer_class_id: null,
    value: "agree",
    reasons: [],
    reason_class_id: null,
    note: null,
    updated_at: reviewDecisionTimes(index),
  }));

const startingDecisions = (taskId: string, slideId: string): ReviewDecision[] => {
  if (participantSignsOut(taskId, slideId)) return answeredForParticipant(taskId, slideId);
  if (!reviewsA1(taskId, slideId)) return [];
  const decided = lenkaDecisionsInReview();
  return reviewObjects.flatMap((item, index) => {
    const decision = decided.get(item.object);
    if (decision === undefined) return [];
    return [
      {
        object: item.object,
        kind: item.kind,
        number: index + 1,
        style: "agree",
        answer: decision.value,
        answer_class_id: null,
        value: decision.value,
        reasons: decision.reason ? [decision.reason] : [],
        reason_class_id: null,
        note: decision.note,
        updated_at: reviewDecisionTimes(index),
      },
    ];
  });
};

export const decisionsFor = (taskId: string, slideId: string): ReviewDecision[] => {
  const kept = savedDecisions.get(savedKey(taskId, slideId));
  const starting = startingDecisions(taskId, slideId);
  if (kept === undefined) return starting;
  const merged = new Map<string, ReviewDecision>(starting.map((item) => [item.object, item]));
  for (const [object, decision] of kept) {
    if (decision === null) merged.delete(object);
    else merged.set(object, decision);
  }
  const order = new Map(reviewObjects.map((item, index) => [item.object, index]));
  return [...merged.values()].sort(
    (a, b) => (order.get(a.object) ?? 0) - (order.get(b.object) ?? 0),
  );
};

const editsKey = "parfocal.fake.review-edits";

type EditStore = Record<string, Record<string, ReviewEdit>>;

let editsMemory: EditStore = {};

const editSession = (): Storage | null =>
  typeof sessionStorage === "undefined" ? null : sessionStorage;

const readEdits = (): EditStore => {
  const stored = editSession()?.getItem(editsKey);
  return stored === null || stored === undefined ? editsMemory : (JSON.parse(stored) as EditStore);
};

const writeEdits = (store: EditStore) => {
  editsMemory = store;
  editSession()?.setItem(editsKey, JSON.stringify(store));
};

const versionsKey = "parfocal.fake.review-edit-versions";

type Versions = Record<string, number>;

let versionsMemory: Record<string, Versions> = {};

const readVersions = (): Record<string, Versions> => {
  const stored = editSession()?.getItem(versionsKey);
  return stored === null || stored === undefined
    ? versionsMemory
    : (JSON.parse(stored) as Record<string, Versions>);
};

const parentOf = (object: string) => object.replace(/[a-z]+$/, "");

const familyOf = (versions: Versions, object: string): Versions =>
  Object.fromEntries(
    Object.entries(versions).filter(
      ([name]) => name.startsWith(object) && parentOf(name) === parentOf(object),
    ),
  );

const countChanges = (key: string, objects: readonly string[]): Versions => {
  const store = readVersions();
  const now = { ...store[key] };
  const touched: Versions = {};
  for (const object of new Set(objects)) {
    now[object] = (now[object] ?? 0) + 1;
    touched[object] = now[object];
  }
  versionsMemory = { ...store, [key]: now };
  editSession()?.setItem(versionsKey, JSON.stringify(versionsMemory));
  return touched;
};

export const outdatedEdit = (
  taskId: string,
  slideId: string,
  object: string,
  version: number | null | undefined,
) => {
  const key = savedKey(taskId, slideId);
  const versions = familyOf(readVersions()[key] ?? {}, object);
  const sum = Object.values(versions).reduce((all, count) => all + count, 0);
  return sum === (version ?? 0)
    ? undefined
    : { object, edit: readEdits()[key]?.[object] ?? null, versions };
};

const noReviewer = "00000000-0000-4000-8000-000000000000";

const editFrom = (
  object: string,
  state: Pick<ReviewEdit, "class_id" | "geometry" | "deleted">,
): ReviewEdit => ({
  object,
  kind: object.includes("C") ? "cell" : "region",
  number: Number(object.replace(/\D/g, "").slice(-3)) || 0,
  split: "train",
  class_id: state.class_id,
  geometry: state.geometry,
  deleted: state.deleted,
  retired: null,
  merged_into: null,
  updated_at: "2026-10-15T10:53:00+02:00",
});

export const rememberEdit = (
  taskId: string,
  slideId: string,
  object: string,
  draft: EditDraft | null,
): { edit: ReviewEdit | undefined; versions: Versions } => {
  const key = savedKey(taskId, slideId);
  const store = readEdits();
  const before = { ...store[key] };
  const kept = { ...before };
  if (draft === null) {
    const regrouped = new Set<string>();
    delete kept[object];
    for (const [name, edit] of Object.entries(kept)) {
      const part = name !== object && name.replace(/[a-z]+$/, "") === object;
      if (!part && edit.merged_into !== object) continue;
      delete kept[name];
      regrouped.add(object);
      if (!part) regrouped.add(name);
    }
    for (const name of regrouped) {
      const last = readHistory()[`${key}:${name}`]?.at(-1);
      if (last?.change !== "edited" && last?.change !== "restored") continue;
      kept[name] = editFrom(name, last);
    }
  } else {
    kept[object] = editFrom(object, {
      class_id: draft.keep_class ? (before[object]?.class_id ?? null) : (draft.class_id ?? null),
      geometry: (draft.geometry as ReviewEdit["geometry"]) ?? null,
      deleted: draft.deleted ?? false,
    });
  }
  writeEdits({ ...store, [key]: kept });
  const saved = kept[object];
  const versions = readHistory();
  const versionKey = `${key}:${object}`;
  writeHistory({
    ...versions,
    [versionKey]: [
      ...(versions[versionKey] ?? []),
      {
        object,
        change: draft !== null ? "edited" : saved === undefined ? "cleared" : "restored",
        class_id: saved?.class_id ?? null,
        class_name: null,
        geometry: saved?.geometry ?? null,
        deleted: saved?.deleted ?? false,
        related: draft === null ? [object] : [],
        reviewer_id: people.LM.id,
        changed_at: new Date().toISOString(),
      },
    ],
  });
  const touched = [...Object.keys(before), ...Object.keys(kept)].filter(
    (name) => name === object || JSON.stringify(before[name]) !== JSON.stringify(kept[name]),
  );
  return { edit: saved, versions: countChanges(key, touched) };
};

const historyKey = "parfocal.fake.review-edit-history";

type HistoryStore = Record<string, ReviewEditVersion[]>;

let historyMemory: HistoryStore = {};

const readHistory = (): HistoryStore => {
  const stored = editSession()?.getItem(historyKey);
  return stored === null || stored === undefined
    ? historyMemory
    : (JSON.parse(stored) as HistoryStore);
};

const writeHistory = (store: HistoryStore) => {
  historyMemory = store;
  editSession()?.setItem(historyKey, JSON.stringify(store));
};

const ringOf = (outline: number[]): ReviewEditVersion["geometry"] => {
  const points: number[][] = [];
  for (let index = 0; index + 1 < outline.length; index += 2) {
    points.push([outline[index] ?? 0, outline[index + 1] ?? 0]);
  }
  const first = points[0];
  return first ? { type: "Polygon", coordinates: [[...points, first]] } : null;
};

export const editHistoryFor = (
  taskId: string,
  slideId: string,
  object: string,
  shown?: number[],
): ReviewEditVersion[] => {
  const ai = reviewObjects.find((item) => item.object === object);
  const outline = shown ?? ai?.outline;
  const original: ReviewEditVersion[] = ai
    ? [
        {
          object,
          change: "ai-original",
          class_id: null,
          class_name: ai.className,
          geometry: outline ? ringOf(outline) : null,
          deleted: false,
          related: [],
          reviewer_id: null,
          changed_at: null,
        },
      ]
    : [];
  return [...original, ...(readHistory()[`${savedKey(taskId, slideId)}:${object}`] ?? [])];
};

export const reviewedLayerFor = (taskId: string, slideId: string): ReviewedLayer => {
  const edits = Object.values(readEdits()[savedKey(taskId, slideId)] ?? {});
  return {
    task_id: taskId,
    slide_id: slideId,
    result_set_id: noReviewer,
    reviewer_id: noReviewer,
    edits,
    added: structuredClone(addedOn(taskId, slideId)),
    marks: structuredClone(marksOn(taskId, slideId)),
    versions: readVersions()[savedKey(taskId, slideId)] ?? {},
    summary: {
      regions: null,
      cells: null,
      retyped: 0,
      reshaped: edits.filter((item) => item.geometry !== null).length,
      deleted: 0,
      split: 0,
      merged: 0,
      added: addedOn(taskId, slideId).length,
    },
  };
};

export const decisionNotesOf = (taskId: string, slideId: string): DecisionNote[] => {
  const task = reviewTasks.find((candidate) => candidate.id === taskId);
  if (task?.code !== "RT-14" || slideId !== reviewedSlide.id || fakeView().viewer === "LM") {
    return [];
  }
  return [
    {
      object: "T5",
      author_id: people.SM.id,
      value: "disagree",
      answer: "disagree",
      reasons: ["boundary_off"],
      note: `Runs past the fold, @[${people.DH.id}] worth a look`,
      mentions: [people.DH.id],
      updated_at: "2026-10-15T11:05:00+02:00",
    },
  ];
};

const fateEdit = (object: string, geometry: ReviewEdit["geometry"]): ReviewEdit => ({
  object,
  kind: "region",
  number: Number(object.replace(/\D/g, "")) || 0,
  split: /[a-z]+$/.exec(object)?.[0] ?? "",
  class_id: null,
  geometry,
  deleted: false,
  retired: null,
  merged_into: null,
  updated_at: new Date().toISOString(),
});

export const rememberSplit = (
  taskId: string,
  slideId: string,
  object: string,
  parts: readonly ReviewEdit["geometry"][],
): SavedReviewEdit[] => {
  const key = savedKey(taskId, slideId);
  const store = readEdits();
  const kept = { ...store[key] };
  kept[object] = { ...fateEdit(object, null), retired: "split" };
  const made = parts.map((geometry, index) =>
    fateEdit(`${object}${"abcdefghijklmnopqrstuvwxyz"[index] ?? ""}`, geometry),
  );
  for (const part of made) kept[part.object] = part;
  writeEdits({ ...store, [key]: kept });
  const versions = countChanges(key, [object, ...made.map((part) => part.object)]);
  return made.map((part) => ({ ...part, versions }));
};

export const rememberMerge = (
  taskId: string,
  slideId: string,
  objects: readonly string[],
  geometry: ReviewEdit["geometry"],
): SavedReviewEdit | undefined => {
  const numberOf = (object: string) => Number(object.replace(/\D/g, "")) || 0;
  const [keeper] = [...objects].sort((left, right) => numberOf(left) - numberOf(right));
  if (keeper === undefined) return undefined;
  const key = savedKey(taskId, slideId);
  const store = readEdits();
  const kept = { ...store[key] };
  const saved = fateEdit(keeper, geometry);
  kept[keeper] = saved;
  for (const object of objects) {
    if (object !== keeper) {
      kept[object] = { ...fateEdit(object, null), retired: "merged", merged_into: keeper };
    }
  }
  writeEdits({ ...store, [key]: kept });
  return { ...saved, versions: countChanges(key, objects) };
};
