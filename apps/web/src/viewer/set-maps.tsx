import { type ResultSet, useGetResultSet, useListProjectClasses } from "@parfocal/api-client";
import { useMemo } from "react";
import { okData } from "../screens/placeholder.tsx";
import { useDisplayDefaults } from "../shell/display-defaults.ts";
import { type ClassPaint, classPaints } from "./class-paint.ts";
import { isClassHidden, useHiddenClasses } from "./hidden-classes.ts";
import type { ViewerModule } from "./magnification-control.tsx";
import { type HiddenIndexes, noneHidden } from "./stage-geometry.ts";
import { type MapSet, StageMaps } from "./stage-maps.tsx";
import type { ViewerEngine } from "./viewer-engine.ts";

export function useSetPaints(setId: string) {
  const { classPalette: palette } = useDisplayDefaults();
  const detail = okData(useGetResultSet(setId, { query: { enabled: setId !== "" } }).data);
  const projectId = detail?.project_id ?? "";
  const projectClasses = okData(
    useListProjectClasses(projectId, { query: { enabled: projectId !== "" } }).data,
  );
  return useMemo(
    () => classPaints(detail?.classes ?? [], projectClasses ?? [], palette),
    [detail, projectClasses, palette],
  );
}

export function useHiddenIndexes(
  engine: ViewerEngine,
  paints: readonly (ClassPaint | undefined)[],
): HiddenIndexes {
  const hidden = useHiddenClasses(engine);
  return useMemo(() => {
    const found = paints.flatMap((paint, index) =>
      isClassHidden(hidden, paint?.name) ? [index] : [],
    );
    return found.length === 0 ? noneHidden : new Set(found);
  }, [hidden, paints]);
}

const mapSetOf = (set: ResultSet): MapSet => ({
  id: set.id,
  name: set.name,
  cells: set.cell_count ?? 0,
});

export function SetMaps({
  engine,
  module,
  slideId,
  taskId,
  shown,
  own,
  heatmapLock,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  slideId: string;
  taskId?: string;
  shown: readonly ResultSet[];
  own?: ResultSet | undefined;
  heatmapLock?: string | undefined;
}) {
  const sets = shown.map(mapSetOf);
  const mapped = [...(own === undefined ? [] : [mapSetOf(own)]), ...sets].find(
    (set) => set.cells > 0,
  );
  const hidden = useHiddenIndexes(engine, useSetPaints(mapped?.id ?? ""));
  return (
    <StageMaps
      engine={engine}
      module={module}
      slideId={slideId}
      taskId={taskId}
      mapped={mapped}
      shown={sets}
      heatmapLock={heatmapLock}
      reviewsSet={own !== undefined}
      hidden={[...hidden]}
    />
  );
}
