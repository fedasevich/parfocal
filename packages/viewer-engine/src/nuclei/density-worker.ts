import { askWorkerOnce, type OneShotWorker } from "../engine/one-shot-worker.ts";
import type { RasterData } from "../overlay/raster-data.ts";
import type { DensityCells } from "./density-of-cells.ts";

export type DensityWorker = OneShotWorker<DensityCells, RasterData | null>;

export function spawnDensityWorker(): DensityWorker {
  return new Worker(new URL("../workers/density.worker.ts", import.meta.url), {
    type: "module",
    name: "parfocal-density",
  });
}

export interface WorkerDensityOptions {
  readonly spawn?: () => DensityWorker;
  readonly signal?: AbortSignal;
}

export function densityInWorker(
  cells: DensityCells,
  options: WorkerDensityOptions = {},
): Promise<RasterData | null> {
  return askWorkerOnce(options.spawn ?? spawnDensityWorker, cells, options.signal);
}
