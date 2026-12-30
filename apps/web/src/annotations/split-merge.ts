import type { Path64, Paths64 } from "clipper2-ts";
import type { Ring } from "./ai-edit.ts";
import { engine, fixedScale, strokeRegion } from "./brush.ts";
import type { Point } from "./polygon-draft.ts";
import { at, type Geometry, ringCount, ringOf } from "./shapes.ts";

export const cutWidthPx = 4;

const sliverShare = 0.02;

const toPath = (ring: Ring): Path64 =>
  ring.map(([x, y]) => ({ x: Math.round(x * fixedScale), y: Math.round(y * fixedScale) }));

const toRing = (path: Path64): Ring =>
  path.map((point) => [point.x / fixedScale, point.y / fixedScale] as const);

function outerRings(
  paths: Paths64,
  rule: "evenOdd" | "nonZero" = "evenOdd",
  sliver = sliverShare,
): Ring[] {
  const { area, FillRule, isPositive, union } = engine();
  const outers = union(paths, rule === "evenOdd" ? FillRule.EvenOdd : FillRule.NonZero)
    .filter((path) => path.length >= 3 && isPositive(path))
    .map((path) => ({ path, size: Math.abs(area(path)) }))
    .sort((left, right) => right.size - left.size);
  const largest = outers[0]?.size ?? 0;
  return outers
    .filter((outer) => outer.size >= largest * sliver)
    .map((outer) => toRing(outer.path));
}

export function ringsOfGeometry(geometry: Geometry): Ring[] {
  const rings: Ring[] = [];
  for (let ring = 0; ring < ringCount(geometry); ring++) {
    const points = ringOf(geometry, ring);
    const pairs: [number, number][] = [];
    for (let index = 0; index + 1 < points.length; index += 2) {
      pairs.push([at(points, index), at(points, index + 1)]);
    }
    rings.push(pairs);
  }
  return rings;
}

export function partsOf(rings: readonly Ring[]): Ring[] {
  return outerRings(rings.map(toPath));
}

export function splitRing(ring: Ring, line: readonly Point[], width: number): Ring[] | null {
  const { difference, FillRule } = engine();
  const cut = strokeRegion(line, width);
  if (cut.length === 0 || ring.length < 3) return null;
  const parts = outerRings(difference([toPath(ring)], cut, FillRule.NonZero));
  return parts.length >= 2 ? parts : null;
}

const seam = 2;

function bridgesOf(shapes: Paths64, gap: number): Paths64 {
  const { area, difference, EndType, FillRule, inflatePaths, JoinType, union } = engine();
  const reach = (gap * fixedScale) / 2 + 1;
  const swollen = inflatePaths(shapes, reach, JoinType.Round, EndType.Polygon);
  const closed = inflatePaths(
    union(swollen, FillRule.NonZero),
    -reach,
    JoinType.Round,
    EndType.Polygon,
  );
  const fills = difference(closed, shapes, FillRule.NonZero).filter((path) => area(path) > 0);
  return fills.flatMap((fill) => {
    const wide = inflatePaths([fill], seam, JoinType.Miter, EndType.Polygon);
    const joined = shapes.filter(
      (shape) => outerRings([...wide, shape], "nonZero", 0).length === 1,
    ).length;
    return joined >= 2 ? wide : [];
  });
}

export function mergeRings(rings: readonly Ring[], gap = 0): Ring | null {
  if (rings.length < 2) return null;
  const { FillRule, union } = engine();
  const upright = rings.flatMap((ring) => union([toPath(ring)], FillRule.NonZero));
  const merged = outerRings(upright, "nonZero");
  if (merged.length === 1) return merged[0] ?? null;
  if (gap <= 0) return null;
  const shapes = union(upright, FillRule.NonZero);
  const bridged = outerRings([...shapes, ...bridgesOf(shapes, gap)], "nonZero", 0);
  return bridged.length === 1 ? (bridged[0] ?? null) : null;
}

const numberOf = (object: string): [number, string] => {
  const found = /(\d+)([a-z]*)$/.exec(object);
  return [Number(found?.[1] ?? 0), found?.[2] ?? ""];
};

export function keeperOf(objects: readonly string[]): string | null {
  const sorted = [...objects].sort((left, right) => {
    const [a, x] = numberOf(left);
    const [b, y] = numberOf(right);
    return a - b || x.localeCompare(y);
  });
  return sorted[0] ?? null;
}
