import { blur, gaussianKernel } from "../overlay/raster-blur.ts";
import type { RasterData } from "../overlay/raster-data.ts";
import { medianDiagonal } from "./density-of-cells.ts";

const fieldMaxCells = 512;
const fieldCellDiagonals = 4;
const fieldBlurCells = 1.2;
const fieldEmptyBelow = 0.05;
const fieldTopQuantile = 0.95;

export interface FieldCells {
  readonly kind: "density" | "confidence";
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly score: Uint8Array;
  readonly diagonal: Uint16Array;
  readonly classIndex: Uint8Array;
  readonly hidden: readonly number[];
}

export interface CellField {
  readonly grid: {
    readonly width: number;
    readonly height: number;
    readonly values: Float32Array<ArrayBuffer>;
    readonly area: RasterData["area"];
  };
  readonly topPerSquarePixel: number;
}

export function cellField(cells: FieldCells): CellField | null {
  const { kind, count, x, y, score, classIndex } = cells;
  const hidden = new Set(cells.hidden);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let row = 0; row < count; row++) {
    if (hidden.has(classIndex[row] ?? -1)) continue;
    const atX = x[row] ?? 0;
    const atY = y[row] ?? 0;
    if (atX < minX) minX = atX;
    if (atY < minY) minY = atY;
    if (atX > maxX) maxX = atX;
    if (atY > maxY) maxY = atY;
  }
  if (maxX < minX) return null;
  const size = Math.max(
    medianDiagonal(cells.diagonal) * fieldCellDiagonals,
    Math.max(maxX - minX, maxY - minY) / fieldMaxCells,
    1,
  );
  const width = Math.ceil((maxX - minX) / size) + 3;
  const height = Math.ceil((maxY - minY) / size) + 3;
  const left = minX - size;
  const top = minY - size;
  const found = new Float32Array(width * height);
  const sums = new Float32Array(width * height);
  for (let row = 0; row < count; row++) {
    if (hidden.has(classIndex[row] ?? -1)) continue;
    const column = Math.floor(((x[row] ?? 0) - left) / size);
    const at = Math.floor(((y[row] ?? 0) - top) / size) * width + column;
    found[at] = (found[at] ?? 0) + 1;
    sums[at] = (sums[at] ?? 0) + (score[row] ?? 0) / 255;
  }
  const kernel = gaussianKernel(fieldBlurCells);
  blur(found, width, height, kernel);
  if (kind === "confidence") blur(sums, width, height, kernel);
  const filled = found.filter((value) => value > fieldEmptyBelow).sort();
  const reference = filled[Math.floor(filled.length * fieldTopQuantile)] ?? 0;
  if (reference <= 0) return null;
  const values = found.map((weight, at) => {
    if (weight <= fieldEmptyBelow) return Number.NaN;
    return kind === "confidence" ? (sums[at] ?? 0) / weight : Math.min(1, weight / reference);
  });
  return {
    grid: {
      width,
      height,
      values,
      area: { x: left, y: top, width: width * size, height: height * size },
    },
    topPerSquarePixel: reference / (size * size),
  };
}
