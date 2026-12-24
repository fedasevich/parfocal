import type { ConfidenceBand } from "./confidence-words.ts";

export const isLowCertainty = (band: ConfidenceBand) => band === "unsure" || band === "doubtful";

export const typeTintShare = 18;

export type AiCallParts = {
  readonly before: string;
  readonly type: string;
  readonly after: string;
  readonly sure: string;
  readonly end: string;
};

export const aiCallText = ({ before, type, after, sure, end }: AiCallParts) =>
  `${before}${type}${after}${sure === "" ? "" : `, ${sure}`}${end}`;
