import { askWorkerOnce, type OneShotWorker } from "../engine/one-shot-worker.ts";
import type { CellField, FieldCells } from "./cell-fields.ts";

export type FieldWorker = OneShotWorker<FieldCells, CellField | null>;

export function spawnFieldWorker(): FieldWorker {
  return new Worker(new URL("../workers/cell-field.worker.ts", import.meta.url), {
    type: "module",
    name: "parfocal-cell-field",
  });
}

export function cellFieldInWorker(
  cells: FieldCells,
  signal: AbortSignal,
  spawn: () => FieldWorker = spawnFieldWorker,
): Promise<CellField | null> {
  return askWorkerOnce(spawn, cells, signal);
}
