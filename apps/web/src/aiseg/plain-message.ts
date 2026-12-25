import { EngineNotReadyError, SamStartError, SamStoppedError } from "@parfocal/viewer-engine";

export const modelNotStartedText = "The model is not running yet";
export const modelNotLoadedText = "The model could not load its files";
export const modelStoppedText = "The model stopped working";

const startable: ReadonlySet<string> = new Set([
  modelNotStartedText,
  modelNotLoadedText,
  modelStoppedText,
]);

export const modelIsDown = (error: unknown): boolean =>
  error instanceof SamStartError || error instanceof SamStoppedError;

export function canStartModel(message: string | null): boolean {
  return message !== null && startable.has(message);
}

export function plainFailure(error: unknown, fallback: string): string {
  if (error instanceof SamStartError) return modelNotLoadedText;
  if (error instanceof SamStoppedError) return modelStoppedText;
  return error instanceof EngineNotReadyError ? modelNotStartedText : fallback;
}
