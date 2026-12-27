import { column, PfcError, type PfcFile } from "./pfc.ts";

export const DENSITY_STEPS = 25_000;
export const UNMEASURED = 65_535;
const MIN_ANGLE_SINE = 0.05;

export type StainDirection = readonly [number, number, number];

export const cellStates = [
  "negative",
  "undefined",
  "positive",
  "weak",
  "moderate",
  "strong",
  "left-out",
  "unmeasured",
] as const;
export type CellState = (typeof cellStates)[number];
export type StainMarkName = "negative" | "undefined" | "positive" | "left-out";

export interface CountRules {
  readonly cutoffs: readonly number[];
  readonly undefined: number;
  readonly hematoxylin: StainDirection;
  readonly dab: StainDirection;
  readonly classesLeftOut: ReadonlySet<number>;
}

export interface CellStain {
  readonly count: number;
  readonly white: StainDirection;
  readonly red: Uint16Array;
  readonly green: Uint16Array;
  readonly blue: Uint16Array;
}

export interface StainNumbers {
  readonly counts: Readonly<Record<CellState, number>>;
  readonly positive: number;
  readonly negative: number;
  readonly undefined: number;
  readonly positiveShare: number | null;
  readonly hScore: number | null;
}

const indexOf = Object.fromEntries(cellStates.map((name, at) => [name, at])) as Record<
  CellState,
  number
>;

export function readCellStain(file: PfcFile): CellStain {
  const { header } = file;
  if (header.kind !== "cell-stain") throw new PfcError(`This is a ${header.kind} file`);
  if (header.steps !== DENSITY_STEPS) throw new PfcError("The stain header is incomplete");
  const white = Array.isArray(header.white) ? header.white.map(Number) : [];
  if (white.length !== 3) throw new PfcError("The stain header names no white");
  const stain = {
    count: header.count,
    white: [white[0] ?? 0, white[1] ?? 0, white[2] ?? 0] as const,
    red: column(file, "red", Uint16Array),
    green: column(file, "green", Uint16Array),
    blue: column(file, "blue", Uint16Array),
  };
  if ([stain.red, stain.green, stain.blue].some((values) => values.length !== stain.count))
    throw new PfcError("The stain file does not have one value per cell");
  return stain;
}

function unit([x, y, z]: StainDirection): StainDirection | null {
  const length = Math.sqrt(x * x + y * y + z * z);
  return length === 0 ? null : [x / length, y / length, z / length];
}

const cross = (a: StainDirection, b: StainDirection): StainDirection => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function brownWeights(
  hematoxylin: StainDirection,
  dab: StainDirection,
): StainDirection | null {
  const blue = unit(hematoxylin);
  const brown = unit(dab);
  if (blue === null || brown === null) return null;
  const rest = cross(blue, brown);
  const sine = Math.sqrt(rest[0] * rest[0] + rest[1] * rest[1] + rest[2] * rest[2]);
  if (sine < MIN_ANGLE_SINE) return null;
  const against = cross(rest, blue);
  const scale = against[0] * brown[0] + against[1] * brown[1] + against[2] * brown[2];
  return [against[0] / scale, against[1] / scale, against[2] / scale];
}

export function cellDarkness(stain: CellStain, weights: StainDirection): Float64Array {
  const [red, green, blue] = weights;
  const values = new Float64Array(stain.count);
  for (let row = 0; row < stain.count; row++) {
    const first = stain.red[row] ?? UNMEASURED;
    values[row] =
      first === UNMEASURED
        ? Number.NaN
        : (first * red + (stain.green[row] ?? 0) * green + (stain.blue[row] ?? 0) * blue) /
          DENSITY_STEPS;
  }
  return values;
}

export function cellStateIndexes(
  darkness: Float64Array,
  classIndex: Uint8Array,
  marks: ReadonlyMap<number, StainMarkName>,
  rowOf: (cell: number) => number,
  rules: CountRules,
): Uint8Array<ArrayBuffer> {
  const states = new Uint8Array(darkness.length);
  const graded = rules.cutoffs.length === 3;
  const [lowest = 0, middle = 0, highest = 0] = rules.cutoffs;
  const gradeOf = (value: number) =>
    value >= highest ? indexOf.strong : value >= middle ? indexOf.moderate : indexOf.weak;
  const below = lowest - rules.undefined;
  const above = lowest + rules.undefined;
  for (let row = 0; row < darkness.length; row++) {
    const value = darkness[row] ?? Number.NaN;
    if (rules.classesLeftOut.has(classIndex[row] ?? -1)) states[row] = indexOf["left-out"];
    else if (Number.isNaN(value)) states[row] = indexOf.unmeasured;
    else if (graded) states[row] = value < lowest ? indexOf.negative : gradeOf(value);
    else if (value < below) states[row] = indexOf.negative;
    else states[row] = value >= above ? indexOf.positive : indexOf.undefined;
  }
  for (const [cell, mark] of marks) {
    const row = rowOf(cell);
    if (row < 0) continue;
    const value = darkness[row] ?? 0;
    states[row] =
      mark === "positive" && graded ? gradeOf(Number.isNaN(value) ? 0 : value) : indexOf[mark];
  }
  return states;
}

export function stainNumbers(states: Uint8Array, graded: boolean): StainNumbers {
  const tally = new Array<number>(cellStates.length).fill(0);
  for (const state of states) tally[state] = (tally[state] ?? 0) + 1;
  const counts = Object.fromEntries(cellStates.map((name, at) => [name, tally[at] ?? 0])) as Record<
    CellState,
    number
  >;
  const positive = counts.positive + counts.weak + counts.moderate + counts.strong;
  const counted = positive + counts.negative;
  const score = counts.weak + 2 * counts.moderate + 3 * counts.strong;
  return {
    counts,
    positive,
    negative: counts.negative,
    undefined: counts.undefined,
    positiveShare: counted === 0 ? null : positive / counted,
    hScore: graded && counted > 0 ? (100 * score) / counted : null,
  };
}

export function darknessBars(
  darkness: Float64Array,
  bars: number,
  top: number,
): { readonly bars: Uint32Array; readonly above: number } {
  const found = new Uint32Array(bars);
  let above = 0;
  for (const value of darkness) {
    if (Number.isNaN(value)) continue;
    if (value >= top) above++;
    const at = Math.min(bars - 1, Math.max(0, Math.floor((value / top) * bars)));
    found[at] = (found[at] ?? 0) + 1;
  }
  return { bars: found, above };
}

export function brownAt(
  density: number,
  dab: StainDirection,
  white: StainDirection,
): StainDirection {
  const direction = unit(dab) ?? [0, 0, 0];
  const shade = (at: 0 | 1 | 2) => Math.round(white[at] * 10 ** (-density * direction[at]));
  return [shade(0), shade(1), shade(2)];
}
