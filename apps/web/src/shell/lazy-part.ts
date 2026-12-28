import { lazy, useEffect, useSyncExternalStore } from "react";
import { loadThroughDrops } from "./stale-chunks.ts";

export const lazyPart: typeof lazy = (load) => lazy(() => loadThroughDrops(load));

export function intentPart<T>(load: () => Promise<T>) {
  let state: { part?: T; failure?: Error } = {};
  let asked = false;
  const listeners = new Set<() => void>();
  const settle = (next: typeof state) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const preload = () => {
    if (asked) return;
    asked = true;
    void loadThroughDrops(load).then(
      (part) => settle({ part }),
      (failure: unknown) => {
        asked = false;
        settle({ failure: failure instanceof Error ? failure : new Error(String(failure)) });
      },
    );
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const current = () => state;
  const usePart = (wanted: boolean): T | undefined => {
    const { part, failure } = useSyncExternalStore(subscribe, current);
    useEffect(() => {
      if (wanted) preload();
    }, [wanted]);
    if (wanted && failure !== undefined) throw failure;
    return part;
  };
  return { preload, usePart };
}
