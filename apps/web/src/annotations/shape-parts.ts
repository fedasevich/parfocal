import type { ShapePart } from "../viewer/viewer-engine.ts";
import { type Whole, wholeOf } from "./whole-shape.ts";

type FlatRing = ArrayLike<number>;

export type Shaped = {
  readonly ring: FlatRing;
  readonly parts?: readonly ShapePart[] | undefined;
};

type Outlined = {
  readonly outline?: readonly number[] | null | undefined;
  readonly whole?: unknown;
};

const known = new WeakMap<object, readonly ShapePart[]>();

function openRing(ring: readonly (readonly number[])[]): number[] {
  const flat = ring.flatMap(([x = 0, y = 0]) => [x, y]);
  const last = flat.length - 2;
  const closes = last > 0 && flat[0] === flat[last] && flat[1] === flat[last + 1];
  return closes ? flat.slice(0, last) : flat;
}

function partsOfWhole(whole: Whole): readonly ShapePart[] {
  const kept = known.get(whole);
  if (kept !== undefined) return kept;
  const polygons = whole.type === "Polygon" ? [whole.coordinates] : whole.coordinates;
  const parts = polygons.map(([outer = [], ...holes]) => ({
    ring: openRing(outer),
    holes: holes.map(openRing),
  }));
  known.set(whole, parts);
  return parts;
}

export function shapePartsOf(whole: unknown): readonly ShapePart[] | undefined {
  const shape = wholeOf(whole);
  return shape === undefined ? undefined : partsOfWhole(shape);
}

export function withParts(whole: unknown): { readonly parts?: readonly ShapePart[] } {
  const parts = shapePartsOf(whole);
  return parts === undefined ? {} : { parts };
}

export const isPlaced = (kind: string | undefined, ring: FlatRing | null | undefined): boolean =>
  (ring?.length ?? 0) >= (kind === "cell" ? 2 : 6);

export const shapedOf = ({ outline, whole }: Outlined): Shaped => ({
  ring: outline ?? [],
  ...withParts(whole),
});

export const ringsOfShape = ({ ring, parts }: Shaped): readonly FlatRing[] =>
  parts === undefined ? [ring] : parts.flatMap((part) => [part.ring, ...(part.holes ?? [])]);

const extents = new WeakMap<readonly ShapePart[], readonly number[]>();

export function outerPoints({ ring, parts }: Shaped): ArrayLike<number> {
  if (parts === undefined) return ring;
  const kept = extents.get(parts);
  if (kept !== undefined) return kept;
  const points = parts.flatMap((part) => Array.from(part.ring));
  extents.set(parts, points);
  return points;
}

export function outlinePoints(item: Outlined | null | undefined): readonly number[] | null {
  if (!item?.outline) return null;
  const parts = shapePartsOf(item.whole);
  return parts === undefined
    ? item.outline
    : Array.from(outerPoints({ ring: item.outline, parts }));
}

function crossings(ring: FlatRing, x: number, y: number): boolean {
  let odd = false;
  const count = ring.length >> 1;
  for (let at = 0, back = count - 1; at < count; back = at, at += 1) {
    const ax = ring[at * 2] ?? 0;
    const ay = ring[at * 2 + 1] ?? 0;
    const bx = ring[back * 2] ?? 0;
    const by = ring[back * 2 + 1] ?? 0;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}

export function insideShape(shape: Shaped, x: number, y: number): boolean {
  if (shape.parts === undefined) return crossings(shape.ring, x, y);
  return shape.parts.some(
    ({ ring, holes = [] }) => crossings(ring, x, y) && !holes.some((hole) => crossings(hole, x, y)),
  );
}

function ringArea(ring: FlatRing): number {
  let twice = 0;
  const count = ring.length >> 1;
  for (let at = 0, back = count - 1; at < count; back = at, at += 1) {
    twice +=
      (ring[back * 2] ?? 0) * (ring[at * 2 + 1] ?? 0) -
      (ring[at * 2] ?? 0) * (ring[back * 2 + 1] ?? 0);
  }
  return Math.abs(twice) / 2;
}

export function shapeArea(shape: Shaped): number {
  if (shape.parts === undefined) return ringArea(shape.ring);
  return shape.parts.reduce(
    (sum, { ring, holes = [] }) =>
      sum + ringArea(ring) - holes.reduce((lost, hole) => lost + ringArea(hole), 0),
    0,
  );
}

export function shapePath(
  shape: Shaped,
  place: (x: number, y: number) => readonly [number | string, number | string] = (x, y) => [x, y],
): string {
  return ringsOfShape(shape)
    .map((ring) => {
      const points: string[] = [];
      for (let at = 0; at + 1 < ring.length; at += 2) {
        points.push(place(ring[at] ?? 0, ring[at + 1] ?? 0).join(" "));
      }
      return `M${points.join("L")}Z`;
    })
    .join("");
}
