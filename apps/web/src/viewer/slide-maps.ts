import { useMemo, useSyncExternalStore } from "react";
import type { RoutePickerSource } from "./route-picker.ts";
import {
  type OverlayHost,
  type SwipeLine,
  type SwipeSide,
  swipedHost,
  type ViewerEngine,
} from "./viewer-engine.ts";

export type SlideMap =
  | "objects"
  | "density"
  | "confidence"
  | "ai-agreement"
  | "reviewer-agreement"
  | "swipe"
  | "swipe-task";

export const taskSide = "task";

type SwipePair = {
  readonly left: string;
  readonly right: readonly string[];
  readonly line: SwipeLine;
};

type State = { readonly map: SlideMap; readonly pair: SwipePair | null };

const nothing: State = { map: "objects", pair: null };
const states = new WeakMap<ViewerEngine, State>();
const listeners = new Set<() => void>();

export const swipeStart = 0.52;

const lowest = 0.04;
const highest = 0.96;
const step = 0.02;
const bigStep = 0.1;

export function clampSplit(split: number): number {
  return Number.isFinite(split) ? Math.min(highest, Math.max(lowest, split)) : swipeStart;
}

export function splitAfterKey(split: number, key: string, shift: boolean): number | null {
  const amount = shift ? bigStep : step;
  if (key === "ArrowLeft" || key === "ArrowDown") return clampSplit(split - amount);
  if (key === "ArrowRight" || key === "ArrowUp") return clampSplit(split + amount);
  if (key === "Home") return lowest;
  if (key === "End") return highest;
  return null;
}

export const isSwipe = (map: SlideMap) => map === "swipe" || map === "swipe-task";

const stateOf = (engine: ViewerEngine) => states.get(engine) ?? nothing;

export function changeMap(engine: ViewerEngine, next: State): void {
  states.set(engine, next);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSlideMap(engine: ViewerEngine): State {
  return useSyncExternalStore(subscribe, () => stateOf(engine));
}

export function clippingRoutes(source: RoutePickerSource, engine: ViewerEngine): RoutePickerSource {
  return {
    wanted: () => (isSwipe(stateOf(engine).map) ? "viv" : source.wanted()),
    subscribe: (notify) => {
      const leaveSource = source.subscribe(notify);
      const leaveMaps = subscribe(notify);
      return () => {
        leaveSource();
        leaveMaps();
      };
    },
  };
}

export function useMapHost(engine: ViewerEngine, setId: string): OverlayHost {
  const { map, pair } = useSlideMap(engine);
  const side: SwipeSide | null =
    !isSwipe(map) || pair === null
      ? null
      : pair.left === setId
        ? "left"
        : pair.right.includes(setId)
          ? "right"
          : null;
  const line = pair?.line;
  return useMemo(
    () => (side === null || line === undefined ? engine : swipedHost(engine, { side, line })),
    [engine, side, line],
  );
}
