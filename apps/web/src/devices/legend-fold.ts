import { useSyncExternalStore } from "react";
import { createDeviceStore } from "../shell/device.ts";

export type LegendFold = "open" | "collapsed" | "hidden";

export const legendFoldKey = "parfocal.device-legend-fold";

const fold = createDeviceStore(
  legendFoldKey,
  (text): LegendFold => (text === "collapsed" || text === "hidden" ? text : "open"),
);

export function useLegendFold(): [LegendFold, (next: LegendFold) => void] {
  return [useSyncExternalStore(fold.subscribe, fold.read), fold.set];
}
