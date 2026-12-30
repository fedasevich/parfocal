import type { StainMarkName } from "@parfocal/viewer-engine";

export const countTools = [
  "count-select",
  "count-hand",
  "count-loop",
  "count-click",
  "count-add",
  "count-merge",
  "count-reshape",
] as const;

export type CountTool = (typeof countTools)[number];

export const countToolOf = (tool: string): CountTool =>
  countTools.find((item) => item === tool) ?? "count-select";

export const toolOfKey: Readonly<Record<string, CountTool>> = {
  kselect: "count-select",
  kpan: "count-hand",
  kloop: "count-loop",
  kclick: "count-click",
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

export const lookKeys = ["kselect", "kpan", "knext", "kprev", "khide"] as const;

export const changeKeys = [
  "kloop",
  "kpositive",
  "knegative",
  "kundefined",
  "kleftout",
  "kclear",
  "kclick",
  "kadd",
  "kmerge",
  "kreshape",
  "klower",
  "khigher",
] as const;

export const mostMerged = 20;
const closeMicrons = 1;
const closePixels = 4;

export const closeGap = (micronsPerPixel: number | null | undefined): number =>
  micronsPerPixel ? closeMicrons / micronsPerPixel : closePixels;

export const mostCorners = 400;
export const widestOutline = 2000;
