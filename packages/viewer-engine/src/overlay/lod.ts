import type { PointBatch, PolygonBatch } from "./batch-types.ts";
import { createPolygonBatch } from "./batches.ts";
import type { DetailSize } from "./types.ts";

export { densityRaster } from "./density-raster.ts";

export type LodTier = "density" | "dots" | "outlines";

export const lodMinShapes = 500;
export const lodLargeFactor = 3;
export const lodDensityBelowPx = 2;
export const lodDotsBelowPx = 7;

const dotShare = 0.3;
const dotMinPx = 0.8;
const dotMaxPx = 2.2;

export interface LodStats {
  readonly nucleusSize: number;
  readonly smallCount: number;
  readonly large: Uint32Array;
  readonly engaged: boolean;
}

export interface LodChoice {
  readonly tier: LodTier;
  readonly dotRadiusPx: number;
}

export const fullDetail: LodChoice = { tier: "outlines", dotRadiusPx: 0 };

export function lodDotRadiusPx(sizePx: number): number {
  const radius = Math.min(dotMaxPx, Math.max(dotMinPx, sizePx * dotShare));
  return Math.round(radius * 10) / 10;
}

export function shapeDiagonals(batch: PolygonBatch): Float32Array {
  const diagonals = new Float32Array(batch.count);
  const { positions, starts } = batch;
  for (let shape = 0; shape < batch.count; shape++) {
    const from = starts[shape] ?? 0;
    const to = starts[shape + 1] ?? 0;
    if (to <= from) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let vertex = from; vertex < to; vertex++) {
      const x = positions[vertex * 2] ?? 0;
      const y = positions[vertex * 2 + 1] ?? 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    diagonals[shape] = Math.hypot(maxX - minX, maxY - minY);
  }
  return diagonals;
}

function medianOf(diagonals: Float32Array): number {
  const sorted = diagonals.slice().sort();
  return sorted[sorted.length >> 1] ?? 0;
}

export function lodStats(batch: PolygonBatch, detail?: DetailSize): LodStats {
  const diagonals = shapeDiagonals(batch);
  const nucleusSize = detail?.size ?? medianOf(diagonals);
  const limit = nucleusSize * lodLargeFactor;
  const large: number[] = [];
  for (let shape = 0; shape < batch.count; shape++) {
    if ((diagonals[shape] ?? 0) > limit) large.push(shape);
  }
  const smallCount = batch.count - large.length;
  return {
    nucleusSize,
    smallCount,
    large: Uint32Array.from(large),
    engaged: smallCount > 0 && (detail?.count ?? smallCount) >= lodMinShapes && nucleusSize > 0,
  };
}

export function chooseLod(stats: LodStats, pixelsPerUnit: number, moving = false): LodChoice {
  if (!stats.engaged || !Number.isFinite(pixelsPerUnit)) return fullDetail;
  const sizePx = stats.nucleusSize * pixelsPerUnit;
  if (sizePx < lodDensityBelowPx) return { tier: "density", dotRadiusPx: 0 };
  if (sizePx < lodDotsBelowPx || moving) {
    return { tier: "dots", dotRadiusPx: lodDotRadiusPx(sizePx) };
  }
  return fullDetail;
}

export function lodKey(choice: LodChoice): string {
  return `${choice.tier}:${choice.dotRadiusPx}`;
}

export function smallShapeIds(count: number, stats: LodStats): Uint32Array {
  const ids = new Uint32Array(stats.smallCount);
  const { large } = stats;
  let nextLarge = 0;
  let cursor = 0;
  for (let shape = 0; shape < count; shape++) {
    if (large[nextLarge] === shape) {
      nextLarge++;
      continue;
    }
    ids[cursor++] = shape;
  }
  return ids;
}

export function smallShapeCentres(batch: PolygonBatch, stats: LodStats): PointBatch {
  const positions = new Float32Array(stats.smallCount * 2);
  const colors = new Uint8Array(stats.smallCount * 4);
  const { large } = stats;
  const { holeStarts } = batch;
  let nextLarge = 0;
  let nextHole = 0;
  let cursor = 0;
  for (let shape = 0; shape < batch.count; shape++) {
    if (large[nextLarge] === shape) {
      nextLarge++;
      continue;
    }
    const from = batch.starts[shape] ?? 0;
    let to = batch.starts[shape + 1] ?? 0;
    while (nextHole < holeStarts.length && (holeStarts[nextHole] ?? 0) <= from) nextHole++;
    to = Math.min(to, holeStarts[nextHole] ?? to);
    let sumX = 0;
    let sumY = 0;
    for (let vertex = from; vertex < to; vertex++) {
      sumX += batch.positions[vertex * 2] ?? 0;
      sumY += batch.positions[vertex * 2 + 1] ?? 0;
    }
    const vertices = Math.max(1, to - from);
    positions[cursor * 2] = sumX / vertices;
    positions[cursor * 2 + 1] = sumY / vertices;
    colors.set(batch.colors.subarray(shape * 4, shape * 4 + 4), cursor * 4);
    cursor++;
  }
  return { count: stats.smallCount, positions, colors };
}

export function largeShapes(batch: PolygonBatch, stats: LodStats): PolygonBatch | null {
  const { large } = stats;
  if (large.length === 0) return null;
  let vertices = 0;
  for (const shape of large)
    vertices += (batch.starts[shape + 1] ?? 0) - (batch.starts[shape] ?? 0);
  const positions = new Float32Array(vertices * 2);
  const starts = new Uint32Array(large.length + 1);
  const colors = new Uint8Array(large.length * 4);
  const holeStarts: number[] = [];
  let hole = 0;
  let cursor = 0;
  large.forEach((shape, index) => {
    const from = batch.starts[shape] ?? 0;
    const to = batch.starts[shape + 1] ?? 0;
    positions.set(batch.positions.subarray(from * 2, to * 2), cursor * 2);
    colors.set(batch.colors.subarray(shape * 4, shape * 4 + 4), index * 4);
    while (hole < batch.holeStarts.length && (batch.holeStarts[hole] ?? 0) < from) hole++;
    while (hole < batch.holeStarts.length && (batch.holeStarts[hole] ?? 0) < to) {
      holeStarts.push((batch.holeStarts[hole++] ?? 0) - from + cursor);
    }
    cursor += to - from;
    starts[index + 1] = cursor;
  });
  return createPolygonBatch({
    positions,
    starts,
    colors,
    holeStarts: Uint32Array.from(holeStarts),
  });
}
