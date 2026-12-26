import type { Point } from "../../annotations/polygon-draft.ts";
import { cropCentre, levelZero } from "../viewer-tools/tool-geometry.ts";
import { hpfSize } from "./slide-geometry.ts";

export type StillImage = "overview" | "hpf";

const tenth = (value: number) => Math.round(value * 10) / 10;

export const imageOfKind = (kind: "region" | "cell"): StillImage =>
  kind === "cell" ? "hpf" : "overview";

export function stillToSlide(point: Point, image: StillImage): Point {
  if (image === "overview") {
    return {
      x: tenth(point.x * levelZero.overview),
      y: tenth(point.y * levelZero.overview),
    };
  }
  return {
    x: tenth(
      cropCentre.hpf[0] * levelZero.overview + (point.x - hpfSize.width / 2) * levelZero.hpf,
    ),
    y: tenth(
      cropCentre.hpf[1] * levelZero.overview + (point.y - hpfSize.height / 2) * levelZero.hpf,
    ),
  };
}

export function ringOfGeometry(geometry: unknown): Point[] | null {
  if (typeof geometry !== "object" || geometry === null) return null;
  const shape = geometry as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(shape.coordinates)) return null;
  if (shape.type !== "Polygon" && shape.type !== "MultiPolygon") return null;
  const first: unknown = shape.coordinates[0];
  const outer: unknown = Array.isArray(first) ? first[0] : null;
  const ring = shape.type === "Polygon" ? first : outer;
  if (!Array.isArray(ring)) return null;
  const points = ring.flatMap((item: unknown) =>
    Array.isArray(item) && typeof item[0] === "number" && typeof item[1] === "number"
      ? [{ x: item[0], y: item[1] }]
      : [],
  );
  const start = points[0];
  const last = points.at(-1);
  const closed = points.length > 1 && start?.x === last?.x && start?.y === last?.y;
  return closed ? points.slice(0, -1) : points;
}
