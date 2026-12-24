import { useSyncExternalStore } from "react";

const wide = "(min-width: 75rem)";
const medium = "(min-width: 60rem)";

function useMatches(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

export function useColumnsThatFit() {
  const roomy = useMatches(wide);
  const started = useMatches(medium);
  return { project: roomy, compute: roomy, started };
}
