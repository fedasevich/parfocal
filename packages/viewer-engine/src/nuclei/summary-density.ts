import { scoreColour } from "../overlay/draw-style.ts";
import type { DetailSize, RasterData } from "../overlay/types.ts";
import type { CellSummary } from "./cell-summary.ts";
import { type DensityCells, densityOfCells, medianDiagonal } from "./density-of-cells.ts";

const scoreColours = (): Uint8Array<ArrayBuffer> => {
  const table = new Uint8Array(256 * 4);
  for (let score = 0; score < 256; score++) table.set(scoreColour(score / 255), score * 4);
  return table;
};

const plainColours = (): Uint8Array<ArrayBuffer> => {
  const table = new Uint8Array(256 * 4);
  for (let score = 0; score < 256; score++) table.set([100, 116, 139, 255], score * 4);
  return table;
};

export function summaryDetail(summary: CellSummary): DetailSize {
  return { count: summary.count, size: medianDiagonal(summary.diagonal) };
}

export type HiddenRows = ReadonlySet<number>;

const noneHidden: HiddenRows = new Set();

export function densityCellsOf(
  summary: CellSummary,
  hidden: HiddenRows = noneHidden,
): DensityCells {
  const { count, x, y, score, diagonal, classIndex } = summary;
  const colours = summary.scoresHidden ? plainColours() : scoreColours();
  if (hidden.size === 0) return { count, x, y, score, diagonal, colours };
  const kept = new Uint32Array(count);
  let shown = 0;
  for (let row = 0; row < count; row++) {
    if (!hidden.has(classIndex[row] ?? -1)) kept[shown++] = row;
  }
  const rows = kept.subarray(0, shown);
  return {
    count: shown,
    x: Float32Array.from(rows, (row) => x[row] ?? 0),
    y: Float32Array.from(rows, (row) => y[row] ?? 0),
    score: Uint8Array.from(rows, (row) => score[row] ?? 0),
    diagonal: Uint16Array.from(rows, (row) => diagonal[row] ?? 0),
    colours,
  };
}

export function summaryDensity(summary: CellSummary, hidden?: HiddenRows): RasterData | null {
  return densityOfCells(densityCellsOf(summary, hidden));
}
