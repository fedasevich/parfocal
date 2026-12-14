import { useMemo } from "react";
import type { StillObject } from "../../viewer/still-engine.tsx";
import type { RasterData } from "../../viewer/viewer-engine.ts";
import { useSetCells } from "./compare-cells.ts";
import { useSetRegions } from "./compare-outline.ts";

export type SetDrawing = {
  readonly objects: readonly StillObject[] | null;
  readonly density: RasterData | null;
};

export function useSetDrawing(setId: string | undefined): SetDrawing {
  const regions = useSetRegions(setId);
  const cells = useSetCells(setId);
  const objects = useMemo(
    () =>
      regions === null && cells === null ? null : [...(regions ?? []), ...(cells?.objects ?? [])],
    [regions, cells],
  );
  return { objects, density: cells?.density ?? null };
}
