import type { AdjudicationObject, ReviewObject } from "@parfocal/api-client";
import type { ProjectClass } from "@parfocal/ui/lib/decision-answers";
import type { ReviewConfidence } from "../review/ai-wording.ts";
import type { ReviewStyle } from "../review/decision-mapping.ts";
import { type AiClaim, cardText } from "../review/decision-style.ts";
import {
  type Answer,
  adjudicatorWhy,
  answerTone,
  countOf,
  styledText,
  styledWord,
  type Tone,
} from "./text.ts";

export type Look = { style: ReviewStyle; classes: ProjectClass[] };

export type ReviewerLine = {
  letter: string;
  text: string;
  tone: Tone;
  note: string | null;
};

export type AdjudicatorCard = {
  why: string | null;
  tally: Record<Answer, number>;
  hiddenNote: string | null;
  drawnBy: string | null;
  headline: string;
  claim: AiClaim | null;
  reviewers: ReviewerLine[];
};

export const reviewObjectOf = (object: AdjudicationObject): ReviewObject => ({
  object: object.object,
  kind: object.kind,
  number: 1,
  class_name: object.ai.class_name,
  score: object.ai.score ?? 0,
  drawn: object.drawn ?? false,
  size_mm: object.size_mm,
  other_class: null,
});

export function adjudicatorCard(
  object: AdjudicationObject,
  look: Look,
  confidence: ReviewConfidence,
): AdjudicatorCard {
  const aiClass = object.ai.class_name;
  const given = object.reviewers.map((answer) => {
    const counted = countOf(look.style, answer.raw, aiClass);
    return {
      counted,
      reason: answer.reason,
      line: {
        letter: answer.reviewer,
        text: styledText(look.style, answer, look.classes, aiClass),
        tone: answerTone[counted],
        note: answer.note,
      } satisfies ReviewerLine,
    };
  });
  const [a, b, ...more] = given;
  const tally = { agree: 0, disagree: 0, unsure: 0 };
  for (const item of given) tally[item.counted] += 1;
  const text = cardText(
    look.style,
    reviewObjectOf(object),
    object.ai.score == null ? "hidden" : confidence,
  );
  return {
    why:
      a && b && more.length === 0
        ? adjudicatorWhy(
            { raw: a.counted, reason: a.reason },
            { raw: b.counted, reason: b.reason },
            object.drawn ? "drawn" : "ai",
          )
        : null,
    tally,
    hiddenNote: hiddenNoteOf(look.style),
    drawnBy: text.drawnBy,
    headline: text.question,
    claim: text.claim,
    reviewers: given.map((item) => item.line),
  };
}

const hiddenNoteOf = ({ claimHidden, kind }: ReviewStyle) => {
  if (!claimHidden) return null;
  return kind === "blind"
    ? "The AI's class is hidden in this task"
    : "The AI's claim is hidden in this task";
};

export const allDecidedHeading = (count: number, asker: string) =>
  `All ${count} decided. ${asker} is told.`;

export function decidedRows(objects: AdjudicationObject[], look: Look) {
  return objects.map((object) => {
    const raw = object.decision;
    return {
      object: object.object,
      kind: object.kind,
      word: raw === null ? null : styledWord(look.style, raw, look.classes, object.ai.class_name),
      tone: raw === null ? null : answerTone[countOf(look.style, raw, object.ai.class_name)],
    };
  });
}

export const sentNoteLine = (asker: string, note: string | null) =>
  note ? `${asker} wrote: ${note}` : null;
