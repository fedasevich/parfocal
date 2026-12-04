import { tissueOrder } from "../screens/review/strip-order.ts";
import type { ClassPalette } from "../shell/display-defaults.ts";
import { type ClassPaint, paintFor } from "./class-paint.ts";
import type { ClassName } from "./viewer-engine.ts";

export type StageStart = { readonly x: number; readonly y: number; readonly scale: number };

export type StageArea = { x: number; y: number; width: number; height: number };

export function startCamera(
  start: StageStart,
  slide: { width: number; height: number },
  fitZoom: number,
) {
  return {
    x: start.x * slide.width,
    y: start.y * slide.height,
    zoom: fitZoom + Math.log2(Math.max(start.scale, 1)),
  };
}

export function viewportRect(
  camera: { x: number; y: number; zoom: number },
  size: { width: number; height: number },
): [number, number, number, number] {
  const scale = 2 ** camera.zoom;
  const width = size.width / scale;
  const height = size.height / scale;
  return [camera.x - width / 2, camera.y - height / 2, width, height];
}

export const reviewMinSide = 768;

export const guidedZoomLimit = { fallbackMagnification: 40 } as const;

const zoomAroundFactors: Record<string, number> = { fit: 1, tight: 1.6, context: 0.6 };

export function framedArea(area: StageArea | null, zoom: string): StageArea | null {
  if (area === null) return null;
  const factor = zoomAroundFactors[zoom] ?? 1;
  if (factor === 1) return area;
  const width = area.width / factor;
  const height = area.height / factor;
  return {
    x: area.x + (area.width - width) / 2,
    y: area.y + (area.height - height) / 2,
    width,
    height,
  };
}

export function outlineArea(
  outline: readonly number[] | null | undefined,
  minSide = 0,
): StageArea | null {
  if (!outline || outline.length < 4) return null;
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (let index = 0; index + 1 < outline.length; index += 2) {
    const x = outline[index] ?? 0;
    const y = outline[index + 1] ?? 0;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const side = Math.max(Math.max(right - left, bottom - top, 1) * 2, minSide);
  return {
    x: (left + right) / 2 - side / 2,
    y: (top + bottom) / 2 - side / 2,
    width: side,
    height: side,
  };
}

export function nextOpenObject(
  order: readonly string[],
  decided: ReadonlySet<string>,
  after: string | null,
): string | null {
  const start = after === null ? -1 : order.indexOf(after);
  const rotated = [...order.slice(start + 1), ...order.slice(0, start + 1)];
  return rotated.find((id) => id !== after && !decided.has(id)) ?? null;
}

const unknownPaint = { className: "other" as ClassName };

const paintOf = (paints: readonly (ClassPaint | undefined)[], index: number | null | undefined) =>
  index === null || index === undefined ? undefined : paints[index];

const painted = (paint: ClassPaint | undefined) =>
  paint === undefined ? unknownPaint : { className: paint.className, classColour: paint.colour };

type ChunkRows = {
  readonly number: ArrayLike<number>;
  readonly offsets: ArrayLike<number>;
  readonly points: Float32Array;
  readonly score: ArrayLike<number>;
};

type LiveCells = {
  forEachLive(visit: (chunk: ChunkRows, local: number, classIndex: number) => void): void;
};

export function chunkCells(
  setId: string,
  cells: LiveCells,
  paints: readonly (ClassPaint | undefined)[],
) {
  const drawn: {
    id: string;
    kind: "cell";
    ring: Float32Array;
    className: ClassName;
    classColour?: ClassPaint["colour"];
    score: number;
  }[] = [];
  cells.forEachLive((chunk, local, classIndex) => {
    const from = (chunk.offsets[local] ?? 0) * 2;
    const to = (chunk.offsets[local + 1] ?? 0) * 2;
    if (to - from < 6) return;
    drawn.push({
      id: `${setId}:${chunk.number[local] ?? local}`,
      kind: "cell",
      ring: chunk.points.subarray(from, to),
      ...painted(paintOf(paints, classIndex)),
      score: (chunk.score[local] ?? 255) / 255,
    });
  });
  return drawn;
}

type SetRegionRow = {
  readonly number: number;
  readonly class_index?: number | null;
  readonly score?: number | null;
  readonly outline: number[];
};

export function setRegions(
  setId: string,
  regions: readonly SetRegionRow[],
  paints: readonly (ClassPaint | undefined)[],
) {
  return regions
    .filter((region) => region.outline.length >= 6)
    .map((region) => ({
      id: `${setId}:region:${region.number}`,
      kind: "region" as const,
      ring: region.outline,
      ...painted(paintOf(paints, region.class_index)),
      score: region.score ?? 1,
    }));
}

type Placeable = {
  readonly object: string;
  readonly kind?: string;
  readonly class_name: string;
  readonly score: number;
  readonly outline?: number[] | null;
};

export function outlineCentre(
  outline: readonly number[] | null | undefined,
): { x: number; y: number; radius: number } | null {
  const area = outlineArea(outline);
  if (area === null) return null;
  return { x: area.x + area.width / 2, y: area.y + area.height / 2, radius: area.width / 4 };
}

export function slideToScreen(
  point: { x: number; y: number },
  camera: { x: number; y: number; zoom: number },
  size: { width: number; height: number },
) {
  const scale = 2 ** camera.zoom;
  return {
    x: (point.x - camera.x) * scale + size.width / 2,
    y: (point.y - camera.y) * scale + size.height / 2,
  };
}

type SummaryRows = {
  readonly count: number;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  readonly diagonal: ArrayLike<number>;
  readonly score: ArrayLike<number>;
};

export function summaryCells(setId: string, summary: SummaryRows) {
  const cells = [];
  for (let row = 0; row < summary.count; row += 1) {
    const x = summary.x[row] ?? 0;
    const y = summary.y[row] ?? 0;
    const half = Math.max(1, (summary.diagonal[row] ?? 2) / 2);
    cells.push({
      id: `${setId}:${row}`,
      kind: "cell" as const,
      ring: [x - half, y - half, x + half, y - half, x + half, y + half, x - half, y + half],
      className: "other" as const,
      score: (summary.score[row] ?? 0) / 255,
    });
  }
  return cells;
}

export function placedObjects(
  objects: readonly Placeable[],
  projectClasses: readonly { id: string; name: string; colour: string }[] = [],
  palette: ClassPalette = "standard",
) {
  return objects.flatMap((item) =>
    item.outline && item.outline.length >= 6
      ? [
          {
            id: item.object,
            kind: item.kind === "cell" ? ("cell" as const) : ("region" as const),
            ring: item.outline,
            ...painted(paintFor(item.class_name, projectClasses, null, palette)),
            score: item.score,
          },
        ]
      : [],
  );
}

export const regionPageLimit = 2000;

export const regionKeepLimit = 20_000;

export function regionBox([left, top, width, height]: readonly [number, number, number, number]) {
  const step = 2 ** Math.ceil(Math.log2(Math.max(width, height, 1)));
  const snapDown = (value: number) => Math.max(0, Math.floor(value / step) * step);
  const snapUp = (value: number) => Math.max(0, Math.ceil(value / step) * step);
  return {
    left: snapDown(left - width / 2),
    top: snapDown(top - height / 2),
    right: snapUp(left + width * 1.5),
    bottom: snapUp(top + height * 1.5),
  };
}

export function mergeRegions<Row extends { readonly number: number }>(
  before: ReadonlyMap<number, Row>,
  rows: readonly Row[],
  keep = regionKeepLimit,
): ReadonlyMap<number, Row> {
  if (rows.every((row) => before.get(row.number) === row)) return before;
  const merged = new Map(before.size + rows.length > keep ? [] : before);
  for (const row of rows) merged.set(row.number, row);
  return merged;
}

export function cellsInTissueOrder<
  Cell extends { object: string; kind: string; outline?: readonly number[] | null },
>(objects: readonly Cell[]): Cell[] {
  const cells = objects.filter((item) => item.kind === "cell");
  const spots = cells.flatMap((cell) => {
    const centre = outlineCentre(cell.outline);
    return centre === null ? [] : [{ object: cell.object, x: centre.x, y: centre.y }];
  });
  const place = new Map(tissueOrder(spots).map((object, index) => [object, index]));
  const placed = cells.filter((cell) => place.has(cell.object));
  placed.sort((a, b) => (place.get(a.object) ?? 0) - (place.get(b.object) ?? 0));
  return [...placed, ...cells.filter((cell) => !place.has(cell.object))];
}
