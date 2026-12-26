import { useSyncExternalStore } from "react";
import { createDeviceStore } from "../shell/device.ts";

export const finishedFoldKey = "parfocal.device-finished-fold";

const fold = createDeviceStore(finishedFoldKey, (text) => (text === "open" ? "open" : "closed"));

const change = (next: boolean) => fold.set(next ? "open" : "closed");

export function useFinishedFold(): [boolean, (next: boolean) => void] {
  return [useSyncExternalStore(fold.subscribe, fold.read) === "open", change];
}
