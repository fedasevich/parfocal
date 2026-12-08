import { useCallback, useSyncExternalStore } from "react";

export const finishedFoldKey = "parfocal.device-finished-fold";

const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(finishedFoldKey) === "open";
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useFinishedFold(): [boolean, (next: boolean) => void] {
  const open = useSyncExternalStore(subscribe, read, () => false);
  const change = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(finishedFoldKey, next ? "open" : "closed");
    } catch {
      return;
    }
    for (const listener of listeners) listener();
  }, []);
  return [open, change];
}
