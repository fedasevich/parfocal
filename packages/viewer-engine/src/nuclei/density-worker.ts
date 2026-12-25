import type { RasterData } from "../overlay/raster-data.ts";
import { type DensityCells, densityOfCells } from "./density-of-cells.ts";

export type DensityReply =
  | { readonly ok: true; readonly raster: RasterData | null }
  | { readonly ok: false; readonly message: string };

export interface DensityScope {
  addEventListener(type: "message", listener: (event: MessageEvent<DensityCells>) => void): void;
  postMessage(message: DensityReply, transfer: Transferable[]): void;
}

export function startDensityWorker(scope: DensityScope): void {
  scope.addEventListener("message", (event) => {
    try {
      const raster = densityOfCells(event.data);
      scope.postMessage({ ok: true, raster }, raster === null ? [] : [raster.rgba.buffer]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The density picture failed";
      scope.postMessage({ ok: false, message }, []);
    }
  });
}

export interface DensityWorker {
  postMessage(message: DensityCells): void;
  addEventListener(type: "message", listener: (event: MessageEvent<DensityReply>) => void): void;
  addEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
  terminate(): void;
}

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
  const { signal } = options;
  signal?.throwIfAborted();
  const worker = (options.spawn ?? spawnDensityWorker)();
  return new Promise<RasterData | null>((resolve, reject) => {
    const stop = () => {
      worker.terminate();
      reject(new DOMException("The density picture is no longer needed", "AbortError"));
    };
    const end = () => {
      signal?.removeEventListener("abort", stop);
      worker.terminate();
    };
    signal?.addEventListener("abort", stop, { once: true });
    worker.addEventListener("message", (event) => {
      end();
      if (event.data.ok) resolve(event.data.raster);
      else reject(new Error(event.data.message));
    });
    worker.addEventListener("error", (event) => {
      end();
      reject(new Error(event.message || "The density worker failed"));
    });
    worker.postMessage(cells);
  });
}
