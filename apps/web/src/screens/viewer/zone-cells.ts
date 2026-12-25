import type { ReviewObject } from "@parfocal/api-client";
import {
  DEFAULT_UNSURE_ZONE_SETTINGS,
  type Extent,
  isUnsureCall,
  type UnsureZone,
  type UnsureZoneSettings,
  unsureZonesFor,
} from "@parfocal/ui/lib/unsure-zones";
import { scoreOf } from "../review/score-of.ts";
import { cellShapes, hpfSize } from "../review/slide-geometry.ts";

export type CellZone = {
  id: string;
  name: string;
  cells: ReviewObject[];
  total: ReviewObject[];
  certainty?: number;
};

export function isUnsureCell(cell: ReviewObject): boolean {
  if (cell.score === null) return false;
  const top = Math.max(cell.score, 1 - cell.score);
  return isUnsureCall(top, 1 - top);
}

export type ZonePlacement = {
  positionOf: (object: string) => { x: number; y: number } | undefined;
  extent: Extent;
};

export function zonesOfCells(
  cells: readonly ReviewObject[],
  placement?: ZonePlacement,
  settings: UnsureZoneSettings = DEFAULT_UNSURE_ZONE_SETTINGS,
): CellZone[] {
  const placed = cells.flatMap((cell) => {
    const shape = placement ? placement.positionOf(cell.object) : cellShapes[cell.object];
    return shape === undefined
      ? []
      : [
          {
            id: cell.object,
            x: shape.x,
            y: shape.y,
            unsure: placement ? true : isUnsureCell(cell),
            topTypes: [cell.class_name, cell.other_class ?? "Other"] as const,
          },
        ];
  });
  const { zones } = unsureZonesFor(
    placed,
    placement ? placement.extent : [0, 0, hpfSize.width, hpfSize.height],
    settings,
  );
  const byId = new Map(cells.map((cell) => [cell.object, cell]));
  const found = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const cell = byId.get(id);
      return cell === undefined ? [] : [cell];
    });
  return zones.map((zone: UnsureZone) => ({
    id: zone.id,
    name: zone.name,
    total: found(zone.cellIds),
    cells: found(zone.unsureCellIds).sort((a, b) =>
      placement ? scoreOf(a) - scoreOf(b) : Math.abs(scoreOf(a) - 0.5) - Math.abs(scoreOf(b) - 0.5),
    ),
  }));
}

const sampleSettings = (square: number): UnsureZoneSettings => ({
  unsure_zone_square_px: square,
  unsure_zone_min_nuclei: 2,
  unsure_zone_min_unsure_percent: 0,
  unsure_zone_min_unsure_cells: 2,
});

const meanScore = (cells: readonly ReviewObject[]) =>
  cells.reduce((sum, cell) => sum + scoreOf(cell), 0) / Math.max(cells.length, 1);

export function placesOfSample(
  cells: readonly ReviewObject[],
  positionOf: (object: string) => { x: number; y: number } | undefined,
): CellZone[] {
  const points = cells.flatMap((cell) => {
    const point = positionOf(cell.object);
    return point === undefined ? [] : [point];
  });
  if (points.length < 2) return [];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const extent: Extent = [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs) + 1,
    Math.max(...ys) + 1,
  ];
  const span = Math.max(extent[2] - extent[0], extent[3] - extent[1]);
  const placement = { positionOf, extent };
  let best: CellZone[] = [];
  for (let square = DEFAULT_UNSURE_ZONE_SETTINGS.unsure_zone_square_px; ; square *= 2) {
    const zones = zonesOfCells(cells, placement, sampleSettings(square));
    if (zones.length > best.length) best = zones;
    if (square >= span) break;
  }
  return best
    .map((zone) => ({ zone, certainty: meanScore(zone.cells) }))
    .sort((a, b) => a.certainty - b.certainty)
    .map(({ zone, certainty }, index) => ({ ...zone, id: `zone-${index + 1}`, certainty }));
}
