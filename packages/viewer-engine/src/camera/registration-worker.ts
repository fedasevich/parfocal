import { askWorkerOnce, type OneShotWorker } from "../engine/one-shot-worker.ts";
import { type GrayImage, type Registration, registerThumbnails } from "./registration.ts";

export interface ThumbnailPair {
  readonly from: GrayImage;
  readonly to: GrayImage;
}

export type RegistrationWorker = OneShotWorker<ThumbnailPair, Registration | null>;

export function spawnRegistrationWorker(): RegistrationWorker {
  return new Worker(new URL("../workers/registration.worker.ts", import.meta.url), {
    type: "module",
    name: "parfocal-registration",
  });
}

export interface WorkerRegistrationOptions {
  readonly spawn?: () => RegistrationWorker;
  readonly signal?: AbortSignal;
}

export async function registerThumbnailsInWorker(
  from: GrayImage,
  to: GrayImage,
  options: WorkerRegistrationOptions = {},
): Promise<Registration | null> {
  const { signal } = options;
  try {
    return await askWorkerOnce(options.spawn ?? spawnRegistrationWorker, { from, to }, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    return registerThumbnails(from, to);
  }
}
