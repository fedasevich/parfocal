import {
  aiHistoryLimit,
  areaGeometryOf,
  handleIndices,
  type Ring,
} from "../annotations/ai-edit.ts";
import type { PolygonDraft } from "../annotations/polygon-draft.ts";
import { minRingPoints, removeRingPoints } from "../annotations/reshape.ts";
import { reshapedWhole, type Whole } from "../annotations/whole-shape.ts";

export type OutlineDraft = {
  readonly object: string;
  readonly base: Ring;
  readonly original: Ring;
  readonly steps: readonly Ring[];
  readonly cursor: number;
  readonly selected: number | null;
  readonly whole?: Whole | undefined;
};

const sameRing = (left: Ring, right: Ring) =>
  left.length === right.length &&
  left.every((point, index) => point[0] === right[index]?.[0] && point[1] === right[index]?.[1]);

export const sameOutline = (left: Ring, right: Ring) =>
  left.length === right.length &&
  left.every(
    ([x, y], index) =>
      Math.abs(x - (right[index]?.[0] ?? Number.NaN)) < 1e-3 &&
      Math.abs(y - (right[index]?.[1] ?? Number.NaN)) < 1e-3,
  );

export const startOutline = (
  object: string,
  ring: Ring,
  original: Ring = ring,
  whole?: Whole,
): OutlineDraft => ({
  object,
  base: ring,
  original,
  steps: [ring],
  cursor: 0,
  selected: null,
  ...(whole === undefined ? {} : { whole }),
});

export const outlineRing = (draft: OutlineDraft): Ring => draft.steps[draft.cursor] ?? draft.base;

export const redrawnShape = (whole: Whole | undefined, from: Ring, to: Ring) =>
  whole === undefined ? areaGeometryOf(to) : reshapedWhole(whole, from, to);

export const outlineShape = (draft: OutlineDraft) =>
  redrawnShape(draft.whole, draft.base, outlineRing(draft));

export const outlineChanged = (draft: OutlineDraft): boolean =>
  !sameRing(outlineRing(draft), draft.base);

export function pushOutline(draft: OutlineDraft, ring: Ring): OutlineDraft {
  if (sameRing(ring, outlineRing(draft))) return draft;
  const steps = [...draft.steps.slice(0, draft.cursor + 1), ring].slice(-(aiHistoryLimit + 1));
  return { ...draft, steps, cursor: steps.length - 1 };
}

const atStep = (draft: OutlineDraft, cursor: number): OutlineDraft => {
  const moved = { ...draft, cursor };
  return outlineRing(moved).length === outlineRing(draft).length
    ? moved
    : { ...moved, selected: null };
};

export const undoOutline = (draft: OutlineDraft): OutlineDraft =>
  draft.cursor > 0 ? atStep(draft, draft.cursor - 1) : draft;

export const redoOutline = (draft: OutlineDraft): OutlineDraft =>
  draft.cursor < draft.steps.length - 1 ? atStep(draft, draft.cursor + 1) : draft;

export const selectOutlinePoint = (draft: OutlineDraft, selected: number | null): OutlineDraft =>
  draft.selected === selected ? draft : { ...draft, selected };

export const canRemoveOutlinePoint = (draft: OutlineDraft): boolean =>
  draft.selected !== null && outlineRing(draft).length > minRingPoints;

export function removeOutlinePoint(draft: OutlineDraft, index = draft.selected): OutlineDraft {
  const next = index === null ? null : removeRingPoints(outlineRing(draft), [index]);
  return selectOutlinePoint(next === null ? draft : pushOutline(draft, next), null);
}

export const everyHandleBelow = 64;

export const outlineHandles = (ring: Ring): readonly number[] =>
  ring.length <= everyHandleBelow ? ring.map((_, index) => index) : handleIndices(ring);

export type HeldPoint = { readonly index: number; readonly added: boolean };

export function shownHandles(
  handles: readonly number[],
  held: HeldPoint | null,
  selected: number | null,
): readonly number[] {
  const placed =
    held?.added === true
      ? handles.map((index) => (index >= held.index ? index + 1 : index))
      : handles;
  const extra = [held?.index ?? null, selected].filter((index) => index !== null);
  return [...new Set([...placed, ...extra])].sort((left, right) => left - right);
}

export const outlineIsOriginal = (draft: OutlineDraft): boolean =>
  sameRing(outlineRing(draft), draft.original);

export const resetOutline = (draft: OutlineDraft): OutlineDraft =>
  selectOutlinePoint(pushOutline(draft, draft.original), null);

export const canUndoOutline = (draft: OutlineDraft): boolean => draft.cursor > 0;

export const canRedoOutline = (draft: OutlineDraft): boolean =>
  draft.cursor < draft.steps.length - 1;

export type Sketch = {
  readonly alone: boolean;
  readonly steps: readonly PolygonDraft[];
  readonly cursor: number;
};

export const startSketch = (alone: boolean): Sketch => ({ alone, steps: [[]], cursor: 0 });

export const sketchFrom = (alone: boolean, points: PolygonDraft): Sketch => ({
  alone,
  steps: [[], points],
  cursor: 1,
});

export const sketchPoints = (sketch: Sketch): PolygonDraft => sketch.steps[sketch.cursor] ?? [];

export function pushSketch(sketch: Sketch, draft: PolygonDraft): Sketch {
  if (draft === sketchPoints(sketch)) return sketch;
  const steps = [...sketch.steps.slice(0, sketch.cursor + 1), draft];
  return { ...sketch, steps, cursor: steps.length - 1 };
}

export const undoSketch = (sketch: Sketch): Sketch =>
  sketch.cursor > 0 ? { ...sketch, cursor: sketch.cursor - 1 } : sketch;

export const redoSketch = (sketch: Sketch): Sketch =>
  sketch.cursor < sketch.steps.length - 1 ? { ...sketch, cursor: sketch.cursor + 1 } : sketch;

export const ringOfPoints = (points: ArrayLike<number>): Ring =>
  Array.from(
    { length: Math.floor(points.length / 2) },
    (_, index) => [points[index * 2] ?? 0, points[index * 2 + 1] ?? 0] as const,
  );
