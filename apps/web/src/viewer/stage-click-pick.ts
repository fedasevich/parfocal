import type { ReviewObject } from "@parfocal/api-client";
import { inRing, type Ring } from "../annotations/ai-edit.ts";

export const clickPickReachScreenPixels = 12;

type Point = { readonly x: number; readonly y: number };

function ringOf(outline: readonly number[] | null | undefined): Ring {
  const ring: [number, number][] = [];
  for (let index = 0; outline && index + 1 < outline.length; index += 2) {
    ring.push([outline[index] ?? 0, outline[index + 1] ?? 0]);
  }
  return ring;
}

function boxOf(ring: readonly (readonly [number, number])[]) {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  return {
    size: width * height,
    x: (Math.max(...xs) + Math.min(...xs)) / 2,
    y: (Math.max(...ys) + Math.min(...ys)) / 2,
  };
}

export function objectAtPoint(
  objects: readonly ReviewObject[],
  at: Point,
  reach: number,
  skip: (object: string) => boolean = () => false,
): string | null {
  let containing: { id: string; size: number } | null = null;
  let near: { id: string; distance: number } | null = null;
  let region: { id: string; size: number } | null = null;
  for (const item of objects) {
    if (skip(item.object)) continue;
    const ring = ringOf(item.outline);
    if (ring.length < 3) continue;
    const box = boxOf(ring);
    const isCell = item.kind === "cell";
    if (inRing(ring, at)) {
      if (isCell && (containing === null || box.size < containing.size)) {
        containing = { id: item.object, size: box.size };
      } else if (!isCell && (region === null || box.size < region.size)) {
        region = { id: item.object, size: box.size };
      }
    } else if (isCell) {
      const distance = Math.hypot(box.x - at.x, box.y - at.y);
      if (distance <= reach && (near === null || distance < near.distance)) {
        near = { id: item.object, distance };
      }
    }
  }
  return containing?.id ?? near?.id ?? region?.id ?? null;
}
