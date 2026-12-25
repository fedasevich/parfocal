import { scoreColour } from "../overlay/draw-style.ts";
import type { DetailSize, RasterData } from "../overlay/types.ts";
import type { CellSummary } from "./cell-summary.ts";
import { type DensityCells, densityOfCells, medianDiagonal } from "./density-of-cells.ts";

const scoreColours = (): Uint8Array<ArrayBuffer> => {
  const table = new Uint8Array(256 * 4);
  for (let score = 0; score < 256; score++) table.set(scoreColour(score / 255), score * 4);
  return table;
};

export function summaryDetail(summary: CellSummary): DetailSize {
  return { count: summary.count, size: medianDiagonal(summary.diagonal) };
}

export function densityCellsOf(summary: CellSummary): DensityCells {
  const { count, x, y, score, diagonal } = summary;
  return { count, x, y, score, diagonal, colours: scoreColours() };
}

export function summaryDensity(summary: CellSummary): RasterData | null {
  return densityOfCells(densityCellsOf(summary));
}
