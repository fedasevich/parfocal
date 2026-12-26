import { type HeatmapFacts, type ResultSet, useGetHeatmap } from "@parfocal/api-client";
import { okData } from "../screens/placeholder.tsx";

export const mayBeHeatmap = (set: ResultSet): boolean =>
  set.status === "ready" && set.cell_count === 0 && set.region_count === 0 && set.zone_count === 0;

const useStoredHeatmap = (set: ResultSet): HeatmapFacts | undefined =>
  okData(
    useGetHeatmap(set.id, { query: { enabled: set.status === "ready", retry: false } }).data,
  ) ?? undefined;

export const useSetHeatmap = (set: ResultSet): HeatmapFacts | undefined => {
  const facts = useStoredHeatmap(set);
  return mayBeHeatmap(set) ? facts : undefined;
};

export const useSetHasHeatmap = (set: ResultSet): boolean => useStoredHeatmap(set) !== undefined;
