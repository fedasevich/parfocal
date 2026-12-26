import type {
  AdjudicationObject,
  AdjudicatorOutlineDraft,
  DisagreementQueue,
  MyAdjudicationTask,
  OutlineDraft,
  QueuedObjectUpdate,
  QueueRow,
  ReviewerLetter,
} from "@parfocal/api-client";
import { wholeOf } from "../../annotations/whole-shape.ts";
import { ringOfGeometry } from "../review/outline-coords.ts";

type Target = { readonly slideId: string; readonly object: string };

const same = (row: { slide_id: string; object: string }, target: Target) =>
  row.slide_id === target.slideId && row.object === target.object;

const withRow = (
  queue: DisagreementQueue,
  target: Target,
  change: (row: QueueRow) => QueueRow,
) => ({
  ...queue,
  rows: queue.rows.map((row) => (same(row, target) ? change(row) : row)),
});

type Picked = {
  readonly outline: number[];
  readonly parts?: number[][];
  readonly whole?: { [key: string]: unknown } | null;
  readonly whole_parts?: ({ [key: string]: unknown } | null)[];
};

const wholeRecord = (geometry: unknown): { [key: string]: unknown } | null => {
  const whole = wholeOf(geometry);
  return whole === undefined ? null : { ...whole };
};

const shapeOfDraft = (picked: Picked | undefined, geometry: OutlineDraft["geometry"]) => ({
  outline: picked?.outline ?? (ringOfGeometry(geometry) ?? []).flatMap(({ x, y }) => [x, y]),
  parts: picked?.parts ?? [],
  whole_parts: picked?.whole_parts ?? [],
  whole: picked === undefined ? wholeRecord(geometry) : (picked.whole ?? null),
});

export function queuedUpdate(
  queue: DisagreementQueue,
  target: Target,
  update: QueuedObjectUpdate,
  by: string,
  now: string,
): DisagreementQueue {
  return withRow(queue, target, (row) => {
    if (update.action === "decide" && update.raw) {
      return {
        ...row,
        state: "decided",
        decision: { raw: update.raw, note: update.note ?? null, by_user_id: by, at: now },
      };
    }
    if (update.action === "keep-type" && update.raw) {
      return {
        ...row,
        state: "decided",
        decision: {
          raw: "",
          kept_type: update.raw,
          note: update.note ?? null,
          by_user_id: by,
          at: now,
        },
      };
    }
    if (update.action === "leave-open") return { ...row, state: "left-open", decision: null };
    if (update.action === "look-again") return { ...row, state: "look-again", edited: null };
    if (update.action === "keep-decisions") return { ...row, edited: null };
    return row;
  });
}

export function queuedSent(
  queue: DisagreementQueue,
  targets: readonly Target[],
  adjudicatorId: string,
  note: string | null,
): DisagreementQueue {
  return {
    ...queue,
    rows: queue.rows.map((row) =>
      targets.some((target) => same(row, target))
        ? {
            ...row,
            state: "with-adjudicator",
            adjudicator: { user_id: adjudicatorId, note },
            decision: null,
          }
        : row,
    ),
  };
}

export function queuedSettled(
  queue: DisagreementQueue,
  target: Target,
  draft: OutlineDraft,
  by: string,
  now: string,
): DisagreementQueue {
  return withRow(queue, target, (row) => {
    const picked = draft.from_user_id
      ? row.outlines?.find((entry) => entry.user_id === draft.from_user_id)
      : undefined;
    return {
      ...row,
      settled_outline: {
        ...shapeOfDraft(picked, draft.geometry),
        from_user_id: draft.from_user_id ?? null,
        by_user_id: by,
        at: now,
      },
    };
  });
}

export function queuedCleared(queue: DisagreementQueue, target: Target): DisagreementQueue {
  return withRow(queue, target, (row) => ({ ...row, settled_outline: null }));
}

const withObject = (
  task: MyAdjudicationTask,
  target: Target,
  change: (object: AdjudicationObject) => AdjudicationObject,
): MyAdjudicationTask => ({
  ...task,
  objects: task.objects.map((object) => (same(object, target) ? change(object) : object)),
});

export function adjudicationDecided(
  task: MyAdjudicationTask,
  target: Target,
  raw: string,
  note: string | null,
): MyAdjudicationTask {
  return withObject(task, target, (object) => ({
    ...object,
    decision: raw,
    decision_note: note,
  }));
}

export function adjudicationSettled(
  task: MyAdjudicationTask,
  target: Target,
  draft: AdjudicatorOutlineDraft,
  now: string,
): MyAdjudicationTask {
  return withObject(task, target, (object) => {
    const letter: ReviewerLetter | null = draft.reviewer ?? null;
    const picked = letter ? object.outlines?.find((entry) => entry.reviewer === letter) : undefined;
    return {
      ...object,
      settled_outline: {
        ...shapeOfDraft(picked, draft.geometry),
        from_reviewer: letter,
        at: now,
      },
    };
  });
}

export function adjudicationCleared(task: MyAdjudicationTask, target: Target): MyAdjudicationTask {
  return withObject(task, target, (object) => ({ ...object, settled_outline: null }));
}
