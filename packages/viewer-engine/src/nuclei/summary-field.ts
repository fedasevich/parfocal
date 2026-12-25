import type { FieldMapKind } from "../overlay/field-maps.ts";
import type { FieldCells } from "./cell-fields.ts";
import type { CellSummary } from "./cell-summary.ts";

export function fieldCellsOf(
  summary: CellSummary,
  kind: FieldMapKind,
  hidden: Iterable<number> = [],
): FieldCells {
  const { count, x, y, score, diagonal, classIndex } = summary;
  return { kind, count, x, y, score, diagonal, classIndex, hidden: [...hidden] };
}

export function hasScores(summary: CellSummary): boolean {
  return !summary.scoresHidden && summary.score.some((value) => value !== summary.score[0]);
}
