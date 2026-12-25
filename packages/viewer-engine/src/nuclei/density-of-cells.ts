import { densityRaster } from "../overlay/density-raster.ts";
import type { RasterData } from "../overlay/raster-data.ts";

export interface DensityCells {
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly score: Uint8Array;
  readonly diagonal: Uint16Array;
  readonly colours: Uint8Array;
}

export function medianDiagonal(diagonal: Uint16Array): number {
  const sorted = Uint16Array.from(diagonal).sort();
  return sorted[sorted.length >> 1] ?? 0;
}

export function densityOfCells(cells: DensityCells): RasterData | null {
  const { count, x, y, score, diagonal, colours } = cells;
  const positions = new Float32Array(count * 2);
  const colors = new Uint8Array(count * 4);
  for (let row = 0; row < count; row++) {
    positions[row * 2] = x[row] ?? 0;
    positions[row * 2 + 1] = y[row] ?? 0;
    const from = (score[row] ?? 0) * 4;
    for (let channel = 0; channel < 4; channel++) {
      colors[row * 4 + channel] = colours[from + channel] ?? 0;
    }
  }
  return densityRaster({ count, positions, colors }, medianDiagonal(diagonal));
}
