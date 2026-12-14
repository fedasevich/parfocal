import { scoreColour } from "../overlay/draw-style.ts";
import { densityRaster } from "../overlay/lod.ts";
import type { RasterData } from "../overlay/types.ts";
import type { CellSummary } from "./cell-summary.ts";

function medianDiagonal(summary: CellSummary): number {
  const sorted = Uint16Array.from(summary.diagonal).sort();
  return sorted[sorted.length >> 1] ?? 0;
}

export function summaryDensity(summary: CellSummary): RasterData | null {
  const { count } = summary;
  const positions = new Float32Array(count * 2);
  const colors = new Uint8Array(count * 4);
  for (let row = 0; row < count; row++) {
    positions[row * 2] = summary.x[row] ?? 0;
    positions[row * 2 + 1] = summary.y[row] ?? 0;
    colors.set(scoreColour((summary.score[row] ?? 0) / 255), row * 4);
  }
  return densityRaster({ count, positions, colors }, medianDiagonal(summary));
}
