import type {
  RegionMeasurement,
  RegionMeasurements,
  SlideMeasurements,
} from "@parfocal/api-client";
import { sortRows, type TableSort } from "@parfocal/ui/lib/table-state";

export const classColumns = 4;
export const pageOfRegions = 300;

export type SortKey = "region" | "class" | "area" | "cells" | "density" | `class-${number}`;
export type RegionSort = TableSort<SortKey>;
export const firstSort: RegionSort = { key: "region", direction: "ascending" };

export type RegionGroup = { slide: SlideMeasurements; rows: RegionMeasurement[] };

const cellValue = (row: RegionMeasurement, key: SortKey): string | number | null => {
  if (key === "region") return row.number;
  if (key === "class") return row.class_name;
  if (key === "area") return row.area_mm2;
  if (key === "cells") return row.cells;
  if (key === "density") return row.cells_per_mm2;
  return row.cells_by_class[Number(key.slice("class-".length))] ?? null;
};

export function groupsOf(found: RegionMeasurements, sort: RegionSort, limit: number) {
  let left = limit;
  const groups: RegionGroup[] = [];
  for (const slide of found.slides) {
    if (left <= 0) break;
    const rows = sortRows(slide.regions, sort, cellValue).slice(0, left);
    left -= rows.length;
    if (rows.length) groups.push({ slide, rows });
  }
  return groups;
}

export const everyRegion = (found: RegionMeasurements) =>
  found.slides.flatMap((slide) => slide.regions);

export function columnsOf(found: RegionMeasurements) {
  const regions = everyRegion(found);
  return {
    mm2: found.slides.some((slide) => slide.pixel_size_known && slide.regions.length > 0),
    cells: regions.some((row) => row.cells !== null),
    named: regions.some((row) => row.class_name !== null),
  };
}

export function areaDecimals(regions: readonly RegionMeasurement[]): number {
  const known = regions.flatMap((row) => (row.area_mm2 ? [row.area_mm2] : []));
  const smallest = Math.min(...known, Number.POSITIVE_INFINITY);
  if (smallest >= 0.1) return 2;
  return smallest >= 0.01 ? 3 : 4;
}

export function densityDecimals(regions: readonly RegionMeasurement[]): number {
  return Math.max(0, ...regions.map((row) => row.cells_per_mm2 ?? 0)) >= 100 ? 0 : 1;
}

export const fixedText = (value: number | null, decimals: number): string =>
  value === null
    ? ""
    : value.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

export const highestDensity = (regions: readonly RegionMeasurement[]) =>
  Math.max(0, ...regions.map((row) => row.cells_per_mm2 ?? 0));

export const regionLabel = (row: { number: number }) => `T${row.number}`;
