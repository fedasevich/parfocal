import type { PointBatch } from "./batch-types.ts";
import type { RasterData } from "./raster-data.ts";

const densityMaxCells = 1024;
const densityBlurCells = 1.2;
const densityMaxAlpha = 0.45;
const densityEmptyBelow = 0.05;
const densityReferenceQuantile = 0.9;

function gaussianKernel(sigma: number): Float32Array {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let offset = -radius; offset <= radius; offset++) {
    const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma));
    kernel[offset + radius] = weight;
    sum += weight;
  }
  return kernel.map((weight) => weight / sum);
}

function addScaled(
  sums: Float64Array,
  field: Float32Array,
  from: number,
  first: number,
  last: number,
  weight: number,
): void {
  for (let x = first; x < last; x++) sums[x] = (sums[x] ?? 0) + (field[from + x] ?? 0) * weight;
}

function blur(field: Float32Array, width: number, height: number, kernel: Float32Array): void {
  const radius = kernel.length >> 1;
  const scratch = new Float32Array(field.length);
  const sums = new Float64Array(width);
  for (let y = 0; y < height; y++) {
    const start = y * width;
    sums.fill(0);
    for (let offset = -radius; offset <= radius; offset++) {
      const weight = kernel[offset + radius] ?? 0;
      const first = Math.min(width, Math.max(0, -offset));
      const last = Math.max(first, Math.min(width, width - offset));
      const leftEdge = (field[start] ?? 0) * weight;
      const rightEdge = (field[start + width - 1] ?? 0) * weight;
      for (let x = 0; x < first; x++) sums[x] = (sums[x] ?? 0) + leftEdge;
      addScaled(sums, field, start + offset, first, last, weight);
      for (let x = last; x < width; x++) sums[x] = (sums[x] ?? 0) + rightEdge;
    }
    scratch.set(sums, start);
  }
  for (let y = 0; y < height; y++) {
    sums.fill(0);
    for (let offset = -radius; offset <= radius; offset++) {
      const row = Math.min(height - 1, Math.max(0, y + offset));
      addScaled(sums, scratch, row * width, 0, width, kernel[offset + radius] ?? 0);
    }
    field.set(sums, y * width);
  }
}

export function densityRaster(centres: PointBatch, nucleusSize: number): RasterData | null {
  if (centres.count === 0) return null;
  const { positions, colors } = centres;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let point = 0; point < centres.count; point++) {
    const x = positions[point * 2] ?? 0;
    const y = positions[point * 2 + 1] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const cell = Math.max(nucleusSize * 2, Math.max(spanX, spanY) / densityMaxCells, 1);
  const width = Math.ceil(spanX / cell) + 2;
  const height = Math.ceil(spanY / cell) + 2;
  const originX = minX - cell;
  const originY = minY - cell;

  const count = new Float32Array(width * height);
  const red = new Float32Array(width * height);
  const green = new Float32Array(width * height);
  const blue = new Float32Array(width * height);
  for (let point = 0; point < centres.count; point++) {
    const column = Math.min(
      width - 1,
      Math.max(0, Math.floor(((positions[point * 2] ?? 0) - originX) / cell)),
    );
    const row = Math.min(
      height - 1,
      Math.max(0, Math.floor(((positions[point * 2 + 1] ?? 0) - originY) / cell)),
    );
    const at = row * width + column;
    count[at] = (count[at] ?? 0) + 1;
    red[at] = (red[at] ?? 0) + (colors[point * 4] ?? 0);
    green[at] = (green[at] ?? 0) + (colors[point * 4 + 1] ?? 0);
    blue[at] = (blue[at] ?? 0) + (colors[point * 4 + 2] ?? 0);
  }

  const kernel = gaussianKernel(densityBlurCells);
  for (const field of [count, red, green, blue]) blur(field, width, height, kernel);

  const filled = count.filter((value) => value > densityEmptyBelow).sort();
  const reference = filled[Math.floor(filled.length * densityReferenceQuantile)] ?? 0;
  if (reference <= 0) return null;

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < count.length; at++) {
    const weight = count[at] ?? 0;
    if (weight <= densityEmptyBelow) continue;
    rgba[at * 4] = (red[at] ?? 0) / weight;
    rgba[at * 4 + 1] = (green[at] ?? 0) / weight;
    rgba[at * 4 + 2] = (blue[at] ?? 0) / weight;
    rgba[at * 4 + 3] = Math.min(1, weight / reference) * densityMaxAlpha * 255;
  }
  return {
    width,
    height,
    rgba,
    area: { x: originX, y: originY, width: width * cell, height: height * cell },
    smooth: true,
  };
}
