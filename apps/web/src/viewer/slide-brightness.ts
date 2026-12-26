import { useSyncExternalStore } from "react";
import { createDeviceNumber } from "./device-number.ts";

export const minBrightness = 20;
export const maxBrightness = 140;
export const brightnessStep = 10;

export const brightnessKeyIds = ["brightup", "brightdown", "brightreset"] as const;

export function brightnessAfterKey(action: string, value: number): number {
  if (action === "brightup") return Math.min(maxBrightness, value + brightnessStep);
  if (action === "brightdown") return Math.max(minBrightness, value - brightnessStep);
  if (action === "brightreset") return 100;
  return value;
}

const store = createDeviceNumber("parfocal.slide-brightness", {
  min: minBrightness,
  max: maxBrightness,
  standard: 100,
});

export const setSlideBrightness = store.set;
export const readSlideBrightness = store.read;
export const subscribeToSlideBrightness = store.subscribe;

export function useSlideBrightness(): [number, (value: number) => void] {
  return [useSyncExternalStore(store.subscribe, store.read), store.set];
}
