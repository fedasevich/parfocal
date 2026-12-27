import type { ClassPaint } from "../class-paint.ts";
import type { PickedCell } from "../result-cell-pick.ts";
import { guidedZoomLimit, outlineArea } from "../stage-geometry.ts";
import type { PagedCells, ViewerEngine } from "../viewer-engine.ts";

export async function pickedCell(
  setId: string,
  paged: PagedCells,
  paints: readonly ClassPaint[],
  number: number,
): Promise<PickedCell | null> {
  const cell = await paged.cell(number);
  if (cell === null || cell.removed) return null;
  return {
    id: `${setId}:${cell.number}`,
    number: cell.number,
    typeName: paints[cell.classIndex]?.name ?? null,
    score: cell.score / 255,
    ring: Array.from(cell.ring),
  };
}

export function flyToCell(engine: ViewerEngine, cell: PickedCell): void {
  const area = outlineArea(cell.ring);
  if (area !== null) void engine.flyToArea(area, guidedZoomLimit);
}
