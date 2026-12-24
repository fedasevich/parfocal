import { scoreColour } from "../overlay/draw-style.ts";
import { densityRaster } from "../overlay/lod.ts";
import type { DetailSize, RasterData } from "../overlay/types.ts";
import type { CellSummary } from "./cell-summary.ts";

function medianDiagonal(summary: CellSummary): number {
  const sorted = Uint16Array.from(summary.diagonal).sort();
  return sorted[sorted.length >> 1] ?? 0;
}

export function summaryDetail(summary: CellSummary): DetailSize {
  return { count: summary.count, size: medianDiagonal(summary) };
}

export function summaryDensity(summary: CellSummary): RasterData | null {
  const { count } = summary;
  const positions = new Float32Array(count * 2);
  const colors = new Uint8Array(count * 4);
  const scoreColours = Array.from({ length: 256 }, (_, score) => scoreColour(score / 255));
  for (let row = 0; row < count; row++) {
    positions[row * 2] = summary.x[row] ?? 0;
    positions[row * 2 + 1] = summary.y[row] ?? 0;
    const colour = scoreColours[summary.score[row] ?? 0];
    for (let channel = 0; channel < 4; channel++) {
      colors[row * 4 + channel] = colour?.[channel] ?? 0;
    }
  }
  return densityRaster({ count, positions, colors }, medianDiagonal(summary));
}
