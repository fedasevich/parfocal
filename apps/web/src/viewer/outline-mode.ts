import { useSyncExternalStore } from "react";
import { createDeviceStore } from "../shell/device.ts";

export const outlineModeChoices = ["fade", "mark-unsure", "bands"] as const;

export type OutlineModeChoice = (typeof outlineModeChoices)[number];

export const outlineModeLabels: Readonly<Record<OutlineModeChoice, string>> = {
  fade: "Fade",
  "mark-unsure": "Mark unsure",
  bands: "Bands",
};

export const defaultOutlineModeChoice: OutlineModeChoice = "fade";

const mode = createDeviceStore(
  "parfocal.outline-mode",
  (text): OutlineModeChoice =>
    outlineModeChoices.find((choice) => choice === text) ?? defaultOutlineModeChoice,
);

export const setOutlineMode = mode.set;

export function useOutlineMode(): [OutlineModeChoice, (next: OutlineModeChoice) => void] {
  return [useSyncExternalStore(mode.subscribe, mode.read), setOutlineMode];
}
