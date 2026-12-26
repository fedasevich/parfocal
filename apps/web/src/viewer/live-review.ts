import {
  addToSplit,
  countOf as countOfDecision,
  emptySplit,
} from "../screens/review/decision-mapping.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import type { LiveDecisionSplit } from "./live-slides.ts";

export type LiveReview = {
  readonly slideName: string;
  readonly split: LiveDecisionSplit & { readonly decided: number; readonly total: number };
  readonly added: readonly string[];
  readonly submitReason: string | undefined;
};

const countOf = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

export function submitReason(openObjects: readonly string[]): string | undefined {
  if (openObjects.length === 0) return undefined;
  if (openObjects.length === 1) return `${openObjects[0]} is still open.`;
  return `${countOf(openObjects.length, "object")} are still open.`;
}

export function liveReview(session: ReviewSession): LiveReview | undefined {
  if (!session.ready || session.decisionsReady === false) return undefined;
  if (session.order !== undefined && session.order !== "ready") return undefined;
  const split = emptySplit(session.style);
  const openObjects: string[] = [];
  for (const object of session.objects) {
    const decision = session.decisions.get(object.object);
    addToSplit(split, decision && countOfDecision(decision));
    if (decision === undefined) openObjects.push(object.object);
  }
  return {
    slideName: session.slideName,
    split: {
      ...split,
      open: openObjects.length,
      decided: session.objects.length - openObjects.length,
      total: session.objects.length,
    },
    added: session.added.map((item) => item.object),
    submitReason: submitReason(openObjects),
  };
}
