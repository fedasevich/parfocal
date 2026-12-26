import type { ReviewDecision, ReviewDecisionDraft, ReviewObject } from "@parfocal/api-client";
import type { ProjectClass } from "@parfocal/ui/components/decision-buttons";
import { nextEditOrder } from "../../annotations/edit-order.ts";
import {
  apiStyleOf,
  countOf,
  decisionBody,
  type ReviewStyle,
  rawOfDecision,
  shownCall,
} from "./decision-mapping.ts";
import type { DecisionQueue, DecisionWrite } from "./decision-queue.ts";

export type DecisionBefore = {
  readonly object: string;
  readonly before: ReviewDecision | null;
};

type Entry = { readonly order: number; readonly items: readonly DecisionBefore[] };

export type DecisionHistory = {
  readonly record: (items: readonly DecisionBefore[]) => number;
  readonly last: () => number | null;
  readonly has: (order: number) => boolean;
  readonly take: (order: number) => readonly DecisionBefore[] | null;
  readonly seal: () => void;
  readonly clear: () => void;
};

export const decisionHistoryLimit = 200;

export function createDecisionHistory(): DecisionHistory {
  let entries: readonly Entry[] = [];
  let sealed = 0;
  return {
    record: (items) => {
      const order = nextEditOrder();
      entries = [...entries, { order, items }].slice(-decisionHistoryLimit);
      return order;
    },
    last: () => {
      const order = entries.at(-1)?.order ?? null;
      return order === null || order <= sealed ? null : order;
    },
    has: (order) => entries.some((entry) => entry.order === order),
    take: (order) => {
      const taken = entries.find((entry) => entry.order === order);
      if (taken === undefined) return null;
      const objects = new Set(taken.items.map((item) => item.object));
      entries = entries.flatMap((entry) => {
        if (entry.order < order) return [entry];
        const items = entry.items.filter((item) => !objects.has(item.object));
        return entry.order === order || items.length === 0 ? [] : [{ ...entry, items }];
      });
      return taken.items;
    },
    seal: () => {
      sealed = entries.at(-1)?.order ?? sealed;
    },
    clear: () => {
      entries = [];
    },
  };
}

const histories = new WeakMap<DecisionQueue, DecisionHistory>();

export function decisionHistoryOf(queue: DecisionQueue): DecisionHistory {
  const found = histories.get(queue) ?? createDecisionHistory();
  histories.set(queue, found);
  return found;
}

export function draftOfDecision(
  decision: ReviewDecision,
  style: ReviewStyle,
  classes: ProjectClass[],
  item: ReviewObject | undefined,
): ReviewDecisionDraft {
  const asGiven = style.kind !== "agree" && decision.style === apiStyleOf[style.kind];
  const answer: ReviewDecisionDraft = asGiven
    ? { answer: decision.answer }
    : decisionBody(
        style,
        rawOfDecision(style, decision, classes, item),
        classes,
        countOf(decision),
      );
  return {
    ...answer,
    ...(asGiven && decision.answer_class_id ? { answer_class_id: decision.answer_class_id } : {}),
    ...shownCall(item, classes),
    ...(decision.ai_class_id
      ? { ai_class_id: decision.ai_class_id, ai_score: decision.ai_score ?? null }
      : {}),
    reasons: decision.reasons,
    reason_class_id: decision.reason_class_id,
    ...(decision.note ? { note: decision.note } : {}),
  };
}

export function undoWrites(
  items: readonly DecisionBefore[],
  style: ReviewStyle,
  classes: ProjectClass[],
  objects: readonly ReviewObject[],
): DecisionWrite[] {
  const opened = items.filter((item) => item.before === null).map((item) => item.object);
  const [first] = opened;
  const clears: DecisionWrite[] =
    first === undefined
      ? []
      : opened.length === 1
        ? [{ kind: "clear", object: first }]
        : [{ kind: "clear-batch", objects: opened }];
  const saves = items.flatMap(({ object, before }): DecisionWrite[] => {
    if (before === null) return [];
    const item = objects.find((entry) => entry.object === object);
    const draft = draftOfDecision(before, style, classes, item);
    const shown = { ...before, reopened_at: null, reopened_note: null };
    return [{ kind: "save", object, draft, shown }];
  });
  return [...clears, ...saves];
}
