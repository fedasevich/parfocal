import type { ReviewObject } from "@parfocal/api-client";
import { ringExtent } from "../annotations/result-objects.ts";
import { insideShape, isPlaced, outerPoints, shapedOf } from "../annotations/shape-parts.ts";

export const clickPickReachScreenPixels = 12;

type Point = { readonly x: number; readonly y: number };

function boxOf(points: ArrayLike<number>) {
  const [left, top, right, bottom] = ringExtent(points) ?? [0, 0, 0, 0];
  return {
    size: (right - left) * (bottom - top),
    x: (right + left) / 2,
    y: (bottom + top) / 2,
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
    const shape = shapedOf(item);
    if (!isPlaced(item.kind, shape.ring)) continue;
    const box = boxOf(outerPoints(shape));
    const isCell = item.kind === "cell";
    if (insideShape(shape, at.x, at.y)) {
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
