import type { OverlayLayer } from "../engine/types.ts";
import type { OverlayHost } from "./controller.ts";

export type SwipeSide = "left" | "right";

export interface SwipeLine {
  at: number;
}

export interface SwipeHalf {
  readonly side: SwipeSide;
  readonly line: SwipeLine;
}

export interface SwipedLayer extends OverlayLayer {
  readonly swipe?: SwipeHalf;
}

export function swipeHalfOf(layer: OverlayLayer): SwipeHalf | undefined {
  return (layer as SwipedLayer).swipe;
}

export function swipedHost(host: OverlayHost, half: SwipeHalf): OverlayHost {
  const onHalf = (layer: OverlayLayer): SwipedLayer => ({ ...layer, swipe: half });
  return {
    registerOverlay: (layer) => {
      const registration = host.registerOverlay(onHalf(layer));
      return { ...registration, update: (next) => registration.update(onHalf(next)) };
    },
  };
}
