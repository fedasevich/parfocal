import type { ScreenRect } from "./minimap-placement.ts";

export const hotWeight = {
  tumorEdge: 3,
  cellToCheck: 4,
  proposal: 5,
  pin: 20,
  currentCell: 50,
  measurementSample: 200,
} as const;

export type ScreenPoint = [number, number];

export function chromeBlocks(chrome: {
  openThread?: ScreenRect | null;
  cellsPanel?: ScreenRect | null;
  cellCard?: ScreenRect | null;
  legend?: ScreenRect | null;
}): ScreenRect[] {
  return [chrome.openThread, chrome.cellsPanel, chrome.cellCard, chrome.legend].filter(
    (rect): rect is ScreenRect => Boolean(rect),
  );
}

export function heldPlacement<T>(shown: T | null, next: T, panning: boolean): T {
  return panning && shown ? shown : next;
}
