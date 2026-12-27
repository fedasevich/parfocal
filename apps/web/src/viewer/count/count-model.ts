import {
  type CountRules,
  cellStates,
  type StainMarkName,
  type StainNumbers,
  stainNumbers,
} from "@parfocal/viewer-engine";

export type EditKind = "add" | "merge" | "reshape";

export type EditState = "positive" | "negative";

export type EditDraft = {
  readonly kind: EditKind;
  readonly outline: readonly number[];
  readonly hides: readonly number[];
  readonly state: EditState;
};

export type CountEditItem = EditDraft & {
  readonly key: string;
  readonly darkness: number | null;
  readonly inside: boolean;
  readonly by: string | null;
  readonly at: string | null;
};

export type CellRef = number | string;

export type Mark = { readonly cell: number; readonly mark: StainMarkName | null };

export type CountParts = {
  readonly states: Uint8Array;
  readonly hidden: Uint8Array;
  readonly edits: readonly CountEditItem[];
  readonly graded: boolean;
  readonly cutoffs: readonly number[];
};

export type CountNumbers = StainNumbers & {
  readonly counted: number;
  readonly low: number | null;
  readonly high: number | null;
};

export const groups = [
  "all",
  "positive",
  "negative",
  "undefined",
  "left-out",
  "by-hand",
  "by-cutoff",
] as const;

export type CellGroup = (typeof groups)[number];

const stateAt = Object.fromEntries(cellStates.map((name, at) => [name, at])) as Record<
  (typeof cellStates)[number],
  number
>;

export const undefinedState = stateAt.undefined;

export const positiveStates: ReadonlySet<number> = new Set([
  stateAt.positive,
  stateAt.weak,
  stateAt.moderate,
  stateAt.strong,
]);

export function editStateIndex(
  edit: Pick<CountEditItem, "state" | "darkness">,
  cutoffs: readonly number[],
): number {
  if (edit.state === "negative") return stateAt.negative;
  if (cutoffs.length !== 3) return stateAt.positive;
  const darkness = edit.darkness ?? 0;
  if (darkness >= (cutoffs[2] ?? 0)) return stateAt.strong;
  return darkness >= (cutoffs[1] ?? 0) ? stateAt.moderate : stateAt.weak;
}

export function hiddenRows(
  count: number,
  rowOf: (cell: number) => number,
  edits: readonly Pick<EditDraft, "hides">[],
  outside: readonly number[],
): Uint8Array {
  const hidden = new Uint8Array(count);
  const hide = (cell: number) => {
    const row = rowOf(cell);
    if (row >= 0) hidden[row] = 1;
  };
  for (const cell of outside) hide(cell);
  for (const edit of edits) for (const cell of edit.hides) hide(cell);
  return hidden;
}

export function countNumbers({ states, hidden, edits, graded, cutoffs }: CountParts): CountNumbers {
  const kept = new Uint8Array(states.length + edits.length);
  let at = 0;
  for (let row = 0; row < states.length; row++) {
    if (hidden[row] === 1) continue;
    kept[at++] = states[row] ?? 0;
  }
  for (const edit of edits) if (edit.inside) kept[at++] = editStateIndex(edit, cutoffs);
  const numbers = stainNumbers(kept.subarray(0, at), graded);
  const counted = numbers.positive + numbers.negative;
  const all = counted + numbers.undefined;
  return {
    ...numbers,
    counted,
    low: all === 0 ? null : numbers.positive / all,
    high: all === 0 ? null : (numbers.positive + numbers.undefined) / all,
  };
}

export function undefinedCells(
  states: Uint8Array,
  hidden: Uint8Array,
  numberOf: (row: number) => number,
): number[] {
  const found: number[] = [];
  for (let row = 0; row < states.length; row++)
    if (states[row] === undefinedState && hidden[row] !== 1) found.push(numberOf(row));
  return found;
}

export function stepUndefined(
  cells: readonly number[],
  from: CellRef | null,
  step: 1 | -1,
): number | null {
  if (cells.length === 0) return null;
  if (typeof from !== "number") return (step > 0 ? cells[0] : cells.at(-1)) ?? null;
  if (step > 0)
    return cells.find((cell) => cell > from) ?? cells.find((cell) => cell !== from) ?? null;
  return cells.findLast((cell) => cell < from) ?? cells.findLast((cell) => cell !== from) ?? null;
}

export function inGroup(group: CellGroup, state: number, byHand: boolean): boolean {
  if (group === "all") return true;
  if (group === "by-hand") return byHand;
  if (group === "by-cutoff") return !byHand;
  if (group === "positive") return positiveStates.has(state);
  return state === stateAt[group];
}

export function mergedState(states: readonly number[]): EditState | null {
  if (states.length === 0) return null;
  if (states.every((state) => positiveStates.has(state))) return "positive";
  return states.every((state) => state === stateAt.negative) ? "negative" : null;
}

export function kindOfEdit(hides: readonly number[]): EditKind {
  if (hides.length === 0) return "add";
  return hides.length === 1 ? "reshape" : "merge";
}

export function ringArea(ring: ArrayLike<number>): number {
  let twice = 0;
  for (let at = 0; at + 1 < ring.length; at += 2) {
    const next = (at + 2) % ring.length;
    twice += (ring[at] ?? 0) * (ring[next + 1] ?? 0) - (ring[next] ?? 0) * (ring[at + 1] ?? 0);
  }
  return Math.abs(twice) / 2;
}

export function cutoffAt(rules: CountRules): number {
  return rules.cutoffs[0] ?? 0;
}

export function shareText(share: number | null): string {
  return share === null ? "" : `${(share * 100).toFixed(1)}%`;
}
