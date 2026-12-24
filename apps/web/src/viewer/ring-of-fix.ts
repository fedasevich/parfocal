import type { EditDraft } from "@parfocal/api-client";
import { ringOfGeometry } from "../screens/review/outline-coords.ts";

type Shaped = { readonly geometry: EditDraft["geometry"]; readonly deleted: boolean };

export function ringOfFix(fix: Shaped | undefined): number[] | null {
  const ring = fix === undefined || fix.deleted ? null : ringOfGeometry(fix.geometry);
  return ring === null || ring.length < 3 ? null : ring.flatMap((point) => [point.x, point.y]);
}
