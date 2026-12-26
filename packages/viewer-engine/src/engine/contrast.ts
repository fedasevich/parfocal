export const minSlideContrast = 50;
export const maxSlideContrast = 200;
export const defaultSlideContrast = 100;

export function clampSlideContrast(percent: number): number {
  if (!Number.isFinite(percent)) return defaultSlideContrast;
  return Math.min(maxSlideContrast, Math.max(minSlideContrast, Math.round(percent)));
}

export function slideContrastFactor(percent: number): number {
  return clampSlideContrast(percent) / 100;
}

export interface SlideLook {
  readonly gain: number;
  readonly offset: number;
}

export function slideLookOf(brightness: number, contrast: number): SlideLook {
  return { gain: brightness * contrast, offset: 0.5 * (1 - contrast) };
}
