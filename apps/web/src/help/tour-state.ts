import { useSyncExternalStore } from "react";

let touring = false;
let helpOpen = false;
let offerShown = false;
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const setTouring = (next: boolean) => {
  if (touring === next) return;
  touring = next;
  emit();
};

window.addEventListener("help", () => {
  helpOpen = true;
  emit();
});

export const closeHelp = () => {
  helpOpen = false;
  emit();
};

let offerSlot: HTMLElement | null = null;

export const setTourOfferSlot = (slot: HTMLElement | null) => {
  if (offerSlot === slot) return;
  offerSlot = slot;
  emit();
};

export const useTourOfferSlot = () =>
  useSyncExternalStore(
    subscribe,
    () => offerSlot,
    () => null,
  );

export const setTourOfferShown = (shown: boolean) => {
  if (offerShown === shown) return;
  offerShown = shown;
  emit();
};

export const useTourCornerBusy = () =>
  useSyncExternalStore(
    subscribe,
    () => offerShown || touring,
    () => false,
  );

export const useTouring = () =>
  useSyncExternalStore(
    subscribe,
    () => touring,
    () => false,
  );

export const useBesideTour = () =>
  useTouring() ? { modal: false, disablePointerDismissal: true } : {};

export const useHelpOpen = () =>
  useSyncExternalStore(
    subscribe,
    () => helpOpen,
    () => false,
  );
