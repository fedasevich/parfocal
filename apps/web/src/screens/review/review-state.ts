import type { ReviewDecision, ReviewObject } from "@parfocal/api-client";
import type { ProjectClass } from "@parfocal/ui/components/decision-buttons";
import {
  addToSplit,
  type Count,
  countOf,
  emptySplit,
  type ReviewStyle,
  rawFor,
  rawOfDecision,
  reasonText,
  takesReasons,
} from "./decision-style.ts";
import { disagreeOptions, savedReasonLabels } from "./disagree-reasons.ts";
import type { SlideCounts } from "./review-top.tsx";

export type Answer = {
  value: Count;
  raw: string;
  reasons: string[];
  note: string | null;
};

export type Answers = Map<string, Answer | null>;

export function reasonLabelsOf(
  decision: ReviewDecision,
  object: ReviewObject | undefined,
  classes: ProjectClass[],
): string[] {
  const options =
    takesReasons(countOf(decision), decision.answer) && object !== undefined
      ? disagreeOptions(object.kind, object.class_name, classes)
      : [];
  return savedReasonLabels(
    decision.reasons,
    decision.reason_class_id,
    options,
    (code) => reasonText[code] ?? code,
  );
}

export function answerFromDecision(
  decision: ReviewDecision,
  style: ReviewStyle,
  object: ReviewObject | undefined,
  classes: ProjectClass[],
): Answer {
  return {
    value: countOf(decision),
    raw: rawOfDecision(style, decision, classes, object),
    reasons: reasonLabelsOf(decision, object, classes),
    note: decision.note,
  };
}

export function baseAnswers(
  objects: ReviewObject[],
  decisions: Map<string, ReviewDecision>,
  style: ReviewStyle,
  stage: "empty" | "review" | "done",
  finishing: Record<string, Count>,
  classes: ProjectClass[],
): Map<string, Answer> {
  const answers = new Map<string, Answer>();
  if (stage === "empty") return answers;
  for (const object of objects) {
    const decision = decisions.get(object.object);
    if (decision) {
      answers.set(object.object, answerFromDecision(decision, style, object, classes));
    } else if (stage === "done") {
      const value = finishing[object.object] ?? "agree";
      answers.set(object.object, {
        value,
        raw: rawFor(style, value, object),
        reasons: [],
        note: null,
      });
    }
  }
  return answers;
}

export function answerOf(base: Map<string, Answer>, overrides: Answers, object: string) {
  const override = overrides.get(object);
  if (override === null) return undefined;
  return override ?? base.get(object);
}

export function countAnswers(
  objects: ReviewObject[],
  answer: (object: string) => Answer | undefined,
  style: Pick<ReviewStyle, "claimHidden"> = { claimHidden: false },
): SlideCounts {
  const split = emptySplit(style);
  for (const object of objects) {
    addToSplit(split, answer(object.object)?.value);
  }
  return { ...split, total: objects.length, decided: objects.length - split.open };
}
