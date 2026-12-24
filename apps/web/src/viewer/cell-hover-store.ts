import type { HoverCell } from "@parfocal/ui/components/cell-hover-card";
import { createContext, useContext, useEffect } from "react";

type Point = { readonly x: number; readonly y: number };

export type HoverHit = {
  readonly key: string;
  readonly cell: HoverCell;
  readonly ring: ArrayLike<number>;
};

export type CellFinder = {
  readonly first: boolean;
  readonly at: (point: Point, perPixel: number) => HoverHit | null;
  readonly byKey: (key: string) => HoverHit | null;
};

export type CellHoverStore = {
  readonly add: (finder: CellFinder) => () => void;
  readonly at: (point: Point, perPixel: number) => HoverHit | null;
  readonly byKey: (key: string) => HoverHit | null;
  readonly subscribe: (listener: () => void) => () => void;
};

export function createCellHoverStore(): CellHoverStore {
  const finders = new Set<CellFinder>();
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };
  const ordered = () => [...finders].sort((a, b) => Number(b.first) - Number(a.first));
  const search = (find: (finder: CellFinder) => HoverHit | null) => {
    for (const finder of ordered()) {
      const hit = find(finder);
      if (hit !== null) return hit;
    }
    return null;
  };
  return {
    add: (finder) => {
      finders.add(finder);
      tell();
      return () => {
        finders.delete(finder);
        queueMicrotask(tell);
      };
    },
    at: (point, perPixel) => search((finder) => finder.at(point, perPixel)),
    byKey: (key) => search((finder) => finder.byKey(key)),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const CellHoverContext = createContext<CellHoverStore | null>(null);

export function useCellFinder(finder: CellFinder | null) {
  const store = useContext(CellHoverContext);
  useEffect(() => (finder === null ? undefined : store?.add(finder)), [store, finder]);
}
