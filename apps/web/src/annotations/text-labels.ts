import { useSyncExternalStore } from "react";
import type { ShapeId } from "./shapes.ts";

type At = { readonly clientX: number; readonly clientY: number };

export function labelUnder(stage: HTMLElement, at: At): ShapeId | null {
  const labels = [...(stage.parentElement?.querySelectorAll<HTMLElement>("[data-label]") ?? [])];
  const hit = labels.findLast((label) => {
    const box = label.getBoundingClientRect();
    return (
      at.clientX >= box.left &&
      at.clientX <= box.right &&
      at.clientY >= box.top &&
      at.clientY <= box.bottom
    );
  });
  return hit === undefined ? null : Number(hit.dataset["label"]);
}

let aimed: ShapeId | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function aimAtLabel(next: ShapeId | null) {
  if (next === aimed) return;
  aimed = next;
  for (const listener of listeners) listener();
}

export const useAimedLabel = () => useSyncExternalStore(subscribe, () => aimed);
