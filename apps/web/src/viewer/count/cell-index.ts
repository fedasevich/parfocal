import type { CellSummary } from "@parfocal/viewer-engine";
import type { Point } from "../../annotations/polygon-draft.ts";
import { insideShape } from "../../annotations/shape-parts.ts";
import { type BoundsIndex, buildBoundsIndex } from "../../annotations/spatial-index.ts";

export type CellCentres = Pick<CellSummary, "count" | "x" | "y">;

export type CellIndex = {
  readonly centres: CellCentres;
  readonly bounds: BoundsIndex;
};

export function buildCellIndex(centres: CellCentres): CellIndex {
  const boxes = new Float32Array(centres.count * 4);
  for (let row = 0; row < centres.count; row++) {
    const x = centres.x[row] ?? 0;
    const y = centres.y[row] ?? 0;
    boxes[row * 4] = x;
    boxes[row * 4 + 1] = y;
    boxes[row * 4 + 2] = x;
    boxes[row * 4 + 3] = y;
  }
  return { centres, bounds: buildBoundsIndex(boxes) };
}

export function rowsInBox(index: CellIndex, a: Point, b: Point): number[] {
  const found: number[] = [];
  index.bounds.query(
    Math.min(a.x, b.x),
    Math.min(a.y, b.y),
    Math.max(a.x, b.x),
    Math.max(a.y, b.y),
    (row) => found.push(row),
  );
  return found.sort((one, other) => one - other);
}

export function rowsInLoop(index: CellIndex, loop: readonly Point[]): number[] {
  if (loop.length < 3) return [];
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of loop) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const ring = loop.flatMap((point) => [point.x, point.y]);
  const { x, y } = index.centres;
  return rowsInBox(index, { x: left, y: top }, { x: right, y: bottom }).filter((row) =>
    insideShape({ ring }, x[row] ?? 0, y[row] ?? 0),
  );
}

export function rowAt(
  index: CellIndex,
  at: Point,
  reach: number,
  largest: number,
  ringOf: (row: number) => ArrayLike<number> | null,
): number | null {
  const around = Math.max(reach, largest);
  let best: number | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  index.bounds.query(at.x - around, at.y - around, at.x + around, at.y + around, (row) => {
    const away = Math.hypot((index.centres.x[row] ?? 0) - at.x, (index.centres.y[row] ?? 0) - at.y);
    const ring = ringOf(row);
    if (ring === null) return;
    const covers = insideShape({ ring }, at.x, at.y);
    if (!covers && away > reach) return;
    const rank = covers ? away - around : away;
    if (rank >= bestRank) return;
    best = row;
    bestRank = rank;
  });
  return best;
}
