import { useSyncExternalStore } from "react";
import { createDeviceStore } from "../shell/device.ts";

const preview = createDeviceStore("parfocal.smart-hover-preview", (text) =>
  text === "off" ? "off" : "on",
);

export const setHoverPreview = (next: boolean): void => preview.set(next ? "on" : "off");

export function useHoverPreview(): [boolean, (next: boolean) => void] {
  return [useSyncExternalStore(preview.subscribe, preview.read) === "on", setHoverPreview];
}
