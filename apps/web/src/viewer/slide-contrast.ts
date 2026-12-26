import { useSyncExternalStore } from "react";
import { createDeviceNumber } from "../shell/device.ts";

export const minContrast = 50;
export const maxContrast = 200;
export const contrastStep = 10;

export const contrastKeyIds = ["contrastup", "contrastdown", "contrastreset"] as const;

export function contrastAfterKey(action: string, value: number): number {
  if (action === "contrastup") return Math.min(maxContrast, value + contrastStep);
  if (action === "contrastdown") return Math.max(minContrast, value - contrastStep);
  if (action === "contrastreset") return 100;
  return value;
}

const store = createDeviceNumber("parfocal.slide-contrast", {
  min: minContrast,
  max: maxContrast,
  standard: 100,
});

export const setSlideContrast = store.set;

export function useSlideContrast(): [number, (value: number) => void] {
  return [useSyncExternalStore(store.subscribe, store.read), store.set];
}
