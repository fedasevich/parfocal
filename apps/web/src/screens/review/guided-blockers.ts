import type { Blocker } from "@parfocal/ui/components/before-you-list";
import type { OpinionQuestion } from "@parfocal/ui/components/slide-done-card";
import type { ReviewSession } from "./review-data.ts";

export function openBlockers(
  openRegions: readonly { object: string }[],
  openCells: number,
  jump: (target: string) => void,
): Blocker[] {
  return [
    ...openRegions.map((region) => ({
      id: region.object,
      text: `${region.object} is still open`,
      goTo: `Go to ${region.object}`,
      onGoTo: () => jump(region.object),
    })),
    ...(openCells
      ? [
          {
            id: "cells",
            text: `${openCells} cell${openCells === 1 ? "" : "s"} in the sample ${openCells === 1 ? "is" : "are"} still open`,
            goTo: "Go to the cells",
            onGoTo: () => jump("cells"),
          },
        ]
      : []),
  ];
}

type ApiQuestion = {
  kind: OpinionQuestion["kind"];
  min?: number;
  max?: number;
  min_label?: string | null | undefined;
  max_label?: string | null | undefined;
  step_labels?: string[] | null | undefined;
};

export function scaleField(question: ApiQuestion): Pick<OpinionQuestion, "scale"> {
  if (question.kind !== "scale") return {};
  const min = question.min ?? 1;
  const max = question.max ?? 5;
  const steps = max - min + 1;
  const labels = Array.from({ length: steps }, (_, step) => {
    const named = question.step_labels?.[step];
    if (named) return named;
    if (step === 0) return question.min_label ?? "";
    return step === steps - 1 ? (question.max_label ?? "") : "";
  });
  return { scale: { min, max, labels } };
}

export const unansweredText = (label: string) => `Required, not answered: ${label}`;

export function opinionQuestions(
  session: ReviewSession,
  opinion: Record<string, string>,
  dropAnswers: readonly string[],
): OpinionQuestion[] {
  return (session.opinion?.questions ?? [])
    .filter((question) => !session.task?.ai_hidden_first_read || question.asked !== "first-read")
    .map((question) => {
      const answerText = opinion[question.key];
      const missing = question.required === true && !answerText && dropAnswers.length > 0;
      return {
        id: question.key,
        question: question.label,
        required: question.required ?? false,
        kind: question.kind,
        ...(question.kind === "choice" ? { options: question.options } : {}),
        ...scaleField(question),
        ...(answerText ? { answer: answerText } : {}),
        ...(missing ? { missing: true } : {}),
      };
    });
}

export function unsureBlockers(ids: readonly string[], jump: (target: string) => void): Blocker[] {
  return ids.map((id) => ({
    id,
    text: `${id} is not sure. The researcher sees it.`,
    goTo: `Go to ${id}`,
    onGoTo: () => jump(id),
  }));
}

export function questionBlockers(
  questions: readonly OpinionQuestion[],
  opinion: Record<string, string>,
): Blocker[] {
  return questions
    .filter((question) => question.required && !opinion[question.id])
    .map((question) => ({
      id: question.id,
      text: unansweredText(question.question),
      goTo: "Answer it",
      target: `[data-question="${question.id}"]`,
    }));
}
