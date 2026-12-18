import { useSyncExternalStore } from "react";
import {
  type DeviceStorage,
  readDeviceSettings,
  writeDeviceSetting,
} from "../shell/device-settings.ts";
import { useDisplayDefaults } from "../shell/display-defaults.ts";

export const setOpacityRange = { min: 0, max: 100, step: 10 } as const;
export const fullSetOpacity = 100;

const storageKey = "display.setOpacity";

type SetOpacities = Readonly<Record<string, number>>;

function stepped(value: unknown): number | null {
  if (typeof value !== "number" || Number.isNaN(value)) return null;
  const snapped = Math.round(value / setOpacityRange.step) * setOpacityRange.step;
  return Math.min(setOpacityRange.max, Math.max(setOpacityRange.min, snapped));
}

export function readSetOpacities(storage?: DeviceStorage): SetOpacities {
  const stored = (storage === undefined ? readDeviceSettings() : readDeviceSettings(storage))[
    storageKey
  ];
  if (typeof stored !== "object" || stored === null) return {};
  const kept: Record<string, number> = {};
  for (const [id, value] of Object.entries(stored)) {
    const opacity = stepped(value);
    if (opacity !== null) kept[id] = opacity;
  }
  return kept;
}

let current: SetOpacities | null = null;
const listeners = new Set<() => void>();

const snapshot = (): SetOpacities => {
  current ??= readSetOpacities();
  return current;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function chooseSetOpacity(setId: string, opacity: number): void {
  const next = stepped(opacity) ?? fullSetOpacity;
  current = { ...snapshot(), [setId]: next };
  writeDeviceSetting(storageKey, current);
  for (const listener of listeners) listener();
}

export function useSetOpacity(setId: string): number {
  const all = useSyncExternalStore(subscribe, snapshot, (): SetOpacities => ({}));
  return all[setId] ?? fullSetOpacity;
}

export function drawnSetOpacity(setOpacity: number, objectOpacity: number): number {
  return Math.round((setOpacity * objectOpacity) / 100);
}

export function useDrawnSetOpacity(setId: string): number {
  const setOpacity = useSetOpacity(setId);
  const { fillOpacity } = useDisplayDefaults();
  return drawnSetOpacity(setOpacity, fillOpacity);
}
