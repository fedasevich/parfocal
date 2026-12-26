import type { MultiPolygonGeometry, PolygonGeometry, Position } from "@parfocal/api-client";
import type { Path64, Paths64 } from "clipper2-ts";
import { clipperReady, engine, fixedScale, withoutTouches } from "./brush.ts";
import { brushToGeoJson } from "./geojson.ts";

export type Whole = PolygonGeometry | MultiPolygonGeometry;

type OuterRing = readonly (readonly [number, number])[];

const partsOfWhole = (whole: Whole): Position[][][] =>
  whole.type === "Polygon" ? [whole.coordinates] : whole.coordinates;

export function wholeOf(geometry: unknown): Whole | undefined {
  if (typeof geometry !== "object" || geometry === null) return undefined;
  const { type, coordinates } = geometry as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(coordinates) || (type !== "Polygon" && type !== "MultiPolygon")) {
    return undefined;
  }
  const whole = geometry as Whole;
  const parts = partsOfWhole(whole);
  return parts.length > 1 || (parts[0]?.length ?? 0) > 1 ? whole : undefined;
}

const closed = (ring: OuterRing): Position[] =>
  [...ring, ring[0] ?? ([0, 0] as const)].map(([x, y]) => [x, y]);

const plain = (ring: OuterRing): PolygonGeometry => ({
  type: "Polygon",
  coordinates: [closed(ring)],
});

const fromParts = (parts: Position[][][]): Whole => {
  const [only, ...rest] = parts;
  return only !== undefined && rest.length === 0
    ? { type: "Polygon", coordinates: only }
    : { type: "MultiPolygon", coordinates: parts };
};

const toPath = (ring: OuterRing): Path64 =>
  ring.map(([x, y]) => ({ x: Math.round(x * fixedScale), y: Math.round(y * fixedScale) }));

function pathsOf(parts: Position[][][]): Paths64 {
  const { FillRule, union } = engine();
  const upright = parts.flatMap((rings) => union(rings.map(toPath), FillRule.EvenOdd));
  return union(upright, FillRule.NonZero);
}

function fromPaths(paths: Paths64): Whole {
  const { area } = engine();
  const kept = paths
    .flatMap(withoutTouches)
    .sort((left, right) => Math.abs(area(right)) - Math.abs(area(left)));
  const ringStarts = new Uint32Array(kept.length + 1);
  kept.forEach((path, ring) => {
    ringStarts[ring + 1] = (ringStarts[ring] ?? 0) + path.length;
  });
  const points = Float32Array.from(
    kept.flatMap((path) => path.flatMap(({ x, y }) => [x / fixedScale, y / fixedScale])),
  );
  return fromParts(brushToGeoJson(points, ringStarts).coordinates);
}

function shiftBetween(from: OuterRing, to: OuterRing): readonly [number, number] | null {
  const [a, b] = [from[0], to[0]];
  if (a === undefined || b === undefined || from.length !== to.length) return null;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const same = from.every(([x, y], index) => {
    const [tx, ty] = to[index] ?? [0, 0];
    return Math.abs(tx - x - dx) < 0.01 && Math.abs(ty - y - dy) < 0.01;
  });
  return same ? [dx, dy] : null;
}

export function reshapedWhole(whole: Whole, from: OuterRing, to: OuterRing): Whole {
  const parts = partsOfWhole(whole);
  const shift = shiftBetween(from, to);
  if (shift !== null) {
    return fromParts(
      parts.map((rings) =>
        rings.map((ring) => ring.map(([x, y]): Position => [x + shift[0], y + shift[1]])),
      ),
    );
  }
  const holes = parts[0]?.slice(1) ?? [];
  const others = parts.slice(1);
  if (!clipperReady()) return fromParts([[closed(to), ...holes], ...others]);
  const { difference, FillRule, union } = engine();
  const filled = union([toPath(to)], FillRule.NonZero);
  const cut = pathsOf(holes.map((hole) => [hole]));
  const body = difference(filled, cut, FillRule.NonZero);
  const inside = isSum(body, filled, cut, -1) && filled.length === 1;
  return inside && standsApart(body, others)
    ? fromParts([[closed(to), ...holes], ...others])
    : joined(body, others);
}

function isSum(all: Paths64, first: Paths64, second: Paths64, sign: 1 | -1): boolean {
  const { areaPaths } = engine();
  const gap = areaPaths(all) - areaPaths(first) - sign * areaPaths(second);
  return all.length === first.length + second.length && Math.abs(gap) < 1;
}

function standsApart(body: Paths64, others: Position[][][]): boolean {
  if (others.length === 0) return true;
  const beside = pathsOf(others);
  const { FillRule, union } = engine();
  return isSum(union([...body, ...beside], FillRule.NonZero), body, beside, 1);
}

function joined(body: Paths64, others: Position[][][]): Whole {
  if (others.length === 0) return fromPaths(body);
  if (standsApart(body, others)) {
    return fromParts([...partsOfWhole(fromPaths(body)), ...others]);
  }
  const { FillRule, union } = engine();
  return fromPaths(union([...body, ...pathsOf(others)], FillRule.NonZero));
}

export type RingAndWhole = { readonly ring: OuterRing; readonly whole?: Whole | undefined };

export function mergedWhole(shapes: readonly RingAndWhole[]): Whole | undefined {
  if (shapes.every(({ whole }) => whole === undefined)) return undefined;
  const parts = shapes.flatMap(({ ring, whole }) => partsOfWhole(whole ?? plain(ring)));
  return wholeOf(fromPaths(pathsOf(parts)));
}

export function splitWholes(whole: Whole | undefined, parts: readonly OuterRing[]): Whole[] {
  if (whole === undefined) return parts.map(plain);
  const { FillRule, intersect, union } = engine();
  const [body = [], ...others] = partsOfWhole(whole);
  const inside = pathsOf([body]);
  return parts.map((part, index) => {
    const cut = intersect(union([toPath(part)], FillRule.NonZero), inside, FillRule.NonZero);
    return index === 0 ? joined(cut, others) : fromPaths(cut);
  });
}

export function untangled(ring: OuterRing): OuterRing[] {
  const { area, FillRule, isPositive, union } = engine();
  const loops = union([toPath(ring)], FillRule.NonZero).flatMap(withoutTouches);
  const signed = loops.map((path) => ({ path, size: Math.abs(area(path)) }));
  const largest = Math.max(0, ...signed.map(({ size }) => size));
  return signed
    .filter(({ path, size }) => isPositive(path) && size >= largest * 0.02)
    .sort((left, right) => right.size - left.size)
    .map(({ path }) => path.map(({ x, y }) => [x / fixedScale, y / fixedScale] as const));
}
