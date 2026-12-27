import type { AllStainMarks, StainRules } from "@parfocal/api-client";
import type { CellState, CountRules, StainDirection, StainMarkName } from "@parfocal/viewer-engine";
import { type ClassPaint, hexToRgba } from "../class-paint.ts";

export const darkestShown = 1.2;
export const cutoffStep = 0.01;
export const widestBand = 0.3;
const usualBand = 0.03;
const usualGradeStep = 0.2;
export const gradeNames = ["weak", "moderate", "strong"] as const;

export const stateHex: Readonly<Record<CellState, string>> = {
  negative: "#12b76a",
  undefined: "#ffe23d",
  positive: "#ff3d9a",
  weak: "#ffb8dc",
  moderate: "#ff3d9a",
  strong: "#b5007a",
  "left-out": "#d4d4d8",
  unmeasured: "#8a8a8a",
};

export const usualBlue: StainDirection = [0.65, 0.704, 0.286];
export const usualBrown: StainDirection = [0.268, 0.57, 0.776];

const directionOf = (given: number[] | undefined, usual: StainDirection): StainDirection =>
  given?.length === 3 ? [given[0] ?? 0, given[1] ?? 0, given[2] ?? 0] : usual;

export function rulesOf(rules: StainRules): CountRules {
  return {
    cutoffs: rules.cutoffs ?? [0.2],
    undefined: rules.undefined ?? usualBand,
    hematoxylin: directionOf(rules.hematoxylin, usualBlue),
    dab: directionOf(rules.dab, usualBrown),
    classesLeftOut: new Set(rules.classes_left_out ?? []),
  };
}

export function savedRules(rules: CountRules): StainRules {
  return {
    cutoffs: [...rules.cutoffs],
    undefined: rules.undefined,
    hematoxylin: [...rules.hematoxylin],
    dab: [...rules.dab],
    classes_left_out: [...rules.classesLeftOut].sort((a, b) => a - b),
  };
}

export const sameRules = (a: CountRules, b: CountRules) =>
  JSON.stringify(savedRules(a)) === JSON.stringify(savedRules(b));

const toStep = (value: number) => Math.round(value / cutoffStep) * cutoffStep;
const rounded = (value: number) => Number(toStep(value).toFixed(2));

export const isGraded = (rules: CountRules) => rules.cutoffs.length === gradeNames.length;

export function withCutoff(rules: CountRules, value: number, at = 0): CountRules {
  const lowest = at === 0 ? 0 : (rules.cutoffs[at - 1] ?? 0) + cutoffStep;
  const highest =
    at === rules.cutoffs.length - 1
      ? darkestShown
      : (rules.cutoffs[at + 1] ?? darkestShown) - cutoffStep;
  const next = rounded(Math.min(highest, Math.max(lowest, value)));
  return {
    ...rules,
    cutoffs: rules.cutoffs.map((cutoff, index) => (index === at ? next : cutoff)),
  };
}

export function withGrades(rules: CountRules, graded: boolean): CountRules {
  if (graded === isGraded(rules)) return rules;
  const first = rules.cutoffs[0] ?? 0;
  if (!graded) return { ...rules, cutoffs: [first], undefined: usualBand };
  const start = Math.min(first, darkestShown - 2 * cutoffStep);
  const step = Math.min(usualGradeStep, (darkestShown - start) / 2);
  return { ...rules, cutoffs: gradeNames.map((_, at) => rounded(start + at * step)), undefined: 0 };
}

export function withBand(rules: CountRules, value: number): CountRules {
  return { ...rules, undefined: rounded(Math.min(widestBand, Math.max(0, value))) };
}

export function withClass(rules: CountRules, index: number, counted: boolean): CountRules {
  const left = new Set(rules.classesLeftOut);
  if (counted) left.delete(index);
  else left.add(index);
  return { ...rules, classesLeftOut: left };
}

export function marksOf(marks: AllStainMarks | undefined): ReadonlyMap<number, StainMarkName> {
  const found = new Map<number, StainMarkName>();
  for (const cell of marks?.negative ?? []) found.set(cell, "negative");
  for (const cell of marks?.undefined ?? []) found.set(cell, "undefined");
  for (const cell of marks?.positive ?? []) found.set(cell, "positive");
  for (const cell of marks?.left_out ?? []) found.set(cell, "left-out");
  return found;
}

export function statePaints(
  states: readonly CellState[],
  nameOf: (state: CellState) => string,
): ClassPaint[] {
  return states.map((state) => ({
    name: nameOf(state),
    className: "other",
    colour: hexToRgba(stateHex[state]) ?? [138, 138, 138, 255],
    hex: stateHex[state],
  }));
}
