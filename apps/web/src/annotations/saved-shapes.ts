import type { AnnotationDraft, DrawingTool } from "@parfocal/api-client";
import type { NewShape } from "./document.ts";
import {
  brushGeometryOf,
  brushToGeoJson,
  markerPointOf,
  pointToGeoJson,
  polygonPointsOf,
  polygonToGeoJson,
  savedArrowKind,
  savedMarkerKind,
  savedPolygonKind,
  savedRulerKind,
  savedTextKind,
  segmentPointsOf,
  segmentToGeoJson,
} from "./geojson.ts";
import { at, type SavedKind, type Shape } from "./shapes.ts";

export type SavedRecord = {
  readonly kind: string;
  readonly geometry: Readonly<Record<string, unknown>>;
  readonly class_id?: string | null;
  readonly text?: string | null;
};

const spot = (shape: Shape) => pointToGeoJson({ x: at(shape.points, 0), y: at(shape.points, 1) });

export const toolOf = (shape: Shape): DrawingTool =>
  shape.provenance.kind === "model" ? "smart-select" : "hand";

export function draftOf(shape: Shape): AnnotationDraft | null {
  switch (shape.kind) {
    case "polygon":
      return {
        kind: shape.savedKind ?? savedPolygonKind,
        geometry: polygonToGeoJson(shape.points),
        class_id: shape.classKey,
        tool: toolOf(shape),
      };
    case "point":
      return { kind: savedMarkerKind, geometry: spot(shape), class_id: shape.classKey };
    case "ruler":
      return { kind: savedRulerKind, geometry: segmentToGeoJson(shape.points) };
    case "arrow":
      return { kind: savedArrowKind, geometry: segmentToGeoJson(shape.points) };
    case "text":
      return shape.text === null
        ? null
        : { kind: savedTextKind, geometry: spot(shape), text: shape.text };
    case "brush":
      return {
        kind: shape.savedKind ?? savedPolygonKind,
        geometry: brushToGeoJson(shape.points, shape.ringStarts),
        class_id: shape.classKey,
        tool: toolOf(shape),
      };
    case "freehand":
    case "rectangle":
    case "ellipse":
      return null;
  }
}

const pointOf = (record: SavedRecord) => {
  const point = markerPointOf(record);
  return point === null ? null : Float32Array.of(point.x, point.y);
};

const drawnTime = (record: { readonly created_at?: string }) => {
  const time = record.created_at === undefined ? Number.NaN : Date.parse(record.created_at);
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
};

export function inDrawnOrder<T extends { readonly created_at?: string }>(
  records: readonly T[],
): T[] {
  return [...records].sort((a, b) => {
    const left = drawnTime(a);
    const right = drawnTime(b);
    return left === right ? 0 : left < right ? -1 : 1;
  });
}

function areaOf(record: SavedRecord, savedKind?: SavedKind): NewShape | null {
  const saved = {
    classKey: record.class_id ?? null,
    ...(savedKind === undefined ? {} : { savedKind }),
  };
  const points = polygonPointsOf(record);
  if (points !== null) return { kind: "polygon", points, ...saved };
  const rings = brushGeometryOf(record);
  return rings === null ? null : { kind: "brush", ...rings, ...saved };
}

export function shapeOf(record: SavedRecord): NewShape | null {
  switch (record.kind) {
    case savedPolygonKind:
      return areaOf(record);
    case savedMarkerKind: {
      const points = pointOf(record);
      return points === null
        ? areaOf(record, savedMarkerKind)
        : { kind: "point", points, classKey: record.class_id ?? null };
    }
    case savedRulerKind:
    case savedArrowKind: {
      const points = segmentPointsOf(record);
      if (points === null) return null;
      return { kind: record.kind === savedRulerKind ? "ruler" : "arrow", points };
    }
    case savedTextKind: {
      const points = pointOf(record);
      const text = record.text?.trim() ?? "";
      return points === null || text === "" ? null : { kind: "text", points, text };
    }
    default:
      return null;
  }
}

export function sameBody(before: Shape, after: Shape): boolean {
  if (before.classKey !== after.classKey || before.text !== after.text) return false;
  if (before.points.length !== after.points.length) return false;
  if (before.ringStarts.length !== after.ringStarts.length) return false;
  if (before.ringStarts.some((value, index) => value !== after.ringStarts[index])) return false;
  return before.points.every((value, index) => value === after.points[index]);
}
