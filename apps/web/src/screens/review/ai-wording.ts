import type { ReviewObject, TaskDisplay } from "@parfocal/api-client";
import type { AiCertainty } from "@parfocal/ui/lib/ai-call";
import {
  aiWording,
  type ConfidenceBand,
  type TyperEvidence,
  unmeasuredTyper,
  type WordingSetting,
} from "@parfocal/ui/lib/confidence-words";
import type { Confidence } from "./decision-mapping.ts";

export type ReviewConfidence = Confidence | "frequency";

export const wordingOfDisplay: Record<ReviewConfidence, WordingSetting> = {
  number: "numbers",
  word: "words",
  frequency: "frequency",
  color: "colour",
  hidden: "hidden",
};

export const confidenceOfWording: Record<WordingSetting, ReviewConfidence> = {
  numbers: "number",
  words: "word",
  frequency: "frequency",
  colour: "color",
  hidden: "hidden",
};

const confidenceOfTask = (value: unknown): ReviewConfidence | null => {
  if (value === "colour") return "color";
  return typeof value === "string" && value in wordingOfDisplay
    ? (value as ReviewConfidence)
    : null;
};

type ConfidenceLock = { setting: string; value: string };

export function reviewConfidence(
  display: TaskDisplay | undefined,
  preset: string | null,
  extraLocks: readonly ConfidenceLock[],
  wording: WordingSetting,
): ReviewConfidence {
  const locks = [
    ...(display?.locks ?? []).map((lock) => ({ setting: lock.setting, value: String(lock.value) })),
    ...extraLocks,
  ];
  const locked = confidenceOfTask(locks.find((lock) => lock.setting === "confidence")?.value);
  if (locked !== null) return locked;
  const picked = confidenceOfTask(
    display?.presets.find((item) => item.name === preset)?.settings.confidence,
  );
  return picked ?? confidenceOfWording[wording];
}

export const reviewTyper = unmeasuredTyper("The AI");

const bandSure: Record<ConfidenceBand, string> = {
  confident: "very sure",
  likely: "fairly sure",
  unsure: "not very sure",
  doubtful: "unsure",
};

export const percentText = (score: number) => `${Math.round(score * 100)}%`;

type Scored = Pick<ReviewObject, "class_name" | "score">;

export function confidenceChip(
  object: Scored,
  confidence: ReviewConfidence,
  typer: TyperEvidence = reviewTyper,
): AiCertainty | null {
  if (confidence === "hidden" || object.score === null) return null;
  const calls = [{ label: object.class_name, probability: object.score }];
  const band = aiWording(calls, wordingOfDisplay[confidence], typer).band;
  if (confidence === "color") return { form: "color", text: bandSure[band], band };
  const shown = sureText(object, confidence, typer).replace(/^, /, "");
  return { form: shown.endsWith("% sure") ? "number" : "word", text: shown, band };
}

export function sureText(
  object: Scored,
  confidence: ReviewConfidence,
  typer: TyperEvidence = reviewTyper,
) {
  if (object.score === null) return "";
  const calls = [{ label: object.class_name, probability: object.score }];
  const shown = aiWording(calls, wordingOfDisplay[confidence], typer);
  if (shown.mode === "percent") {
    return `, ${percentText(object.score)} sure`;
  }
  if (shown.mode === "frequency" && shown.text !== null) {
    return `, ${shown.text.slice(object.class_name.length + 2)}`;
  }
  return shown.mode === "plain" ? `, ${bandSure[shown.band]}` : "";
}
