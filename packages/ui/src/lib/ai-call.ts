import type { ConfidenceBand } from "./confidence-words.ts";

export const isLowCertainty = (band: ConfidenceBand) => band === "unsure" || band === "doubtful";

export const typeTintShare = 18;

export type AiCertainty = {
  readonly form: "number" | "word" | "color";
  readonly text: string;
  readonly band: ConfidenceBand;
};
