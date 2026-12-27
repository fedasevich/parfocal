import type { StainMarkName } from "@parfocal/viewer-engine";

export const countTools = [
  "count-select",
  "count-loop",
  "count-add",
  "count-merge",
  "count-reshape",
] as const;

export type CountTool = (typeof countTools)[number];

export const countToolOf = (tool: string): CountTool =>
  countTools.find((item) => item === tool) ?? "count-select";

export const toolOfKey: Readonly<Record<string, CountTool>> = {
  kselect: "count-select",
  kloop: "count-loop",
  kadd: "count-add",
  kmerge: "count-merge",
  kreshape: "count-reshape",
};

export const markOfKey: Readonly<Record<string, StainMarkName>> = {
  kpositive: "positive",
  knegative: "negative",
  kundefined: "undefined",
  kleftout: "left-out",
};

export const keyOfMark: Readonly<Record<StainMarkName, string>> = {
  positive: "kpositive",
  negative: "knegative",
  undefined: "kundefined",
  "left-out": "kleftout",
};

export const markNames: readonly StainMarkName[] = [
  "positive",
  "negative",
  "undefined",
  "left-out",
];

export const lookKeys = ["kselect", "knext", "kprev", "khide"] as const;

export const changeKeys = [
  "kloop",
  "kpositive",
  "knegative",
  "kundefined",
  "kleftout",
  "kclear",
  "kadd",
  "kmerge",
  "kreshape",
  "klower",
  "khigher",
] as const;

export const mostMerged = 20;
export const mostCorners = 400;
export const widestOutline = 2000;

export const steps = ["cutoff", "undefined", "finish"] as const;

export type CountStep = (typeof steps)[number];

export function firstStep(facts: {
  readonly revision: number;
  readonly byHand: number;
  readonly open: number;
}): CountStep {
  if (facts.revision === 0 && facts.byHand === 0) return "cutoff";
  return facts.open > 0 ? "undefined" : "finish";
}
