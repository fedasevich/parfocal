import { handleIndices, type Ring } from "./ai-edit.ts";
import { ringsOfShape, type Shaped } from "./shape-parts.ts";
import { at, isClosedKind, outlineOf, type Shape } from "./shapes.ts";

export const thumbBoxPx = 20;
export const thumbPaddingPx = 1.5;
export const thumbPointLimit = 24;
export const thumbSampleLimit = 256;

export function fitRing(ring: Ring, box = thumbBoxPx, padding = thumbPaddingPx): Ring {
  if (ring.length === 0) return [];
  let [left, top, right, bottom] = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];
  for (const [x, y] of ring) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  const width = right - left;
  const height = bottom - top;
  const longest = Math.max(width, height);
  const scale = longest === 0 ? 0 : (box - padding * 2) / longest;
  const offsetX = (box - width * scale) / 2;
  const offsetY = (box - height * scale) / 2;
  return ring.map(([x, y]) => [offsetX + (x - left) * scale, offsetY + (y - top) * scale] as const);
}

export function thumbPath(ring: Ring, limit = thumbPointLimit): string {
  const kept = handleIndices(ring, limit).map((index) => ring[index] ?? ([0, 0] as const));
  const fitted = fitRing(kept);
  return fitted.length < 3 ? "" : closedPath(fitted);
}

function closedPath(fitted: Ring): string {
  const round = (value: number) => Math.round(value * 100) / 100;
  const steps = fitted.map(([x, y], index) => `${index === 0 ? "M" : "L"}${round(x)} ${round(y)}`);
  return `${steps.join("")}Z`;
}

const cache = new WeakMap<Float32Array, string>();

export function thumbPathOf(shape: Shape): string | null {
  if (!isClosedKind(shape.kind)) return null;
  const cached = cache.get(shape.points);
  if (cached !== undefined) return cached === "" ? null : cached;
  const outline = outlineOf(shape);
  const end =
    shape.kind === "brush" && shape.ringStarts.length > 1
      ? Math.min(at(shape.ringStarts, 1) * 2, outline.length)
      : outline.length;
  const ring: [number, number][] = [];
  for (let index = 0; index + 1 < end; index += 2) {
    ring.push([at(outline, index), at(outline, index + 1)]);
  }
  const path = thumbPath(ring);
  cache.set(shape.points, path);
  return path === "" ? null : path;
}

export function sampledRing(flat: ArrayLike<number>, limit = thumbSampleLimit): Ring {
  const count = Math.floor(flat.length / 2);
  const step = Math.max(1, count / limit);
  const ring: [number, number][] = [];
  for (let position = 0; position < count; position += step) {
    const index = Math.floor(position) * 2;
    ring.push([flat[index] ?? 0, flat[index + 1] ?? 0]);
  }
  return ring;
}

const flatCache = new WeakMap<object, string>();

function thumbPathOfRings(rings: readonly Ring[]): string {
  const kept = rings.map((ring) =>
    handleIndices(ring, thumbPointLimit).map((index) => ring[index] ?? ([0, 0] as const)),
  );
  const fitted = fitRing(kept.flat());
  let from = 0;
  return kept
    .map((ring) => {
      const placed = fitted.slice(from, from + ring.length);
      from += ring.length;
      return placed.length < 3 ? "" : closedPath(placed);
    })
    .join("");
}

export function thumbPathOfRing(
  flat: ArrayLike<number> | null | undefined,
  parts?: Shaped["parts"],
): string | null {
  if (!flat || flat.length < 6) return null;
  const key = (parts ?? flat) as object;
  const cached = flatCache.get(key);
  if (cached !== undefined) return cached === "" ? null : cached;
  const rings = ringsOfShape({ ring: flat, parts });
  const path = thumbPathOfRings(rings.map((ring) => sampledRing(ring)));
  flatCache.set(key, path);
  return path === "" ? null : path;
}
