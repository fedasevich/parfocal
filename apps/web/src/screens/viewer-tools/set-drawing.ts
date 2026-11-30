import { useMemo } from "react";
import type { StillObject } from "../../viewer/still-engine.tsx";
import { useSetCells } from "./compare-cells.ts";
import { useSetRegions } from "./compare-outline.ts";

export type SetDrawing = {
  readonly objects: readonly StillObject[] | null;
  readonly draw: "outline" | "dots";
};

export function useSetDrawing(setId: string | undefined): SetDrawing {
  const regions = useSetRegions(setId);
  const cells = useSetCells(setId);
  const objects = useMemo(
    () =>
      regions === null && cells === null ? null : [...(regions ?? []), ...(cells?.objects ?? [])],
    [regions, cells],
  );
  const draw = cells !== null && !regions?.length ? cells.draw : "outline";
  return { objects, draw };
}
