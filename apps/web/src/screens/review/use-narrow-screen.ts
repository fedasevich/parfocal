import { useSyncExternalStore } from "react";

export const narrowScreenQuery = "(max-width: 767px)";

const subscribe = (notify: () => void) => {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(narrowScreenQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

export const isNarrowScreen = () =>
  typeof window.matchMedia === "function" && window.matchMedia(narrowScreenQuery).matches;

export function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribe, isNarrowScreen, () => false);
}
