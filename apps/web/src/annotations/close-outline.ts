import { loadClipper } from "./brush.ts";
import { pointsCross } from "./reshape.ts";
import { untangled } from "./whole-shape.ts";

export function closeOutline(
  points: Float32Array,
  save: (points: Float32Array) => void,
  failed: () => void,
): void {
  if (!pointsCross(points)) {
    save(points);
    return;
  }
  const ring = Array.from(
    { length: points.length >> 1 },
    (_, index) => [points[index * 2] ?? 0, points[index * 2 + 1] ?? 0] as const,
  );
  void loadClipper().then(() => {
    for (const outline of untangled(ring)) save(Float32Array.from(outline.flat()));
  }, failed);
}
