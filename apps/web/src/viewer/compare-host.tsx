import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { gridOf } from "../screens/viewer-tools/compare-layout.ts";
import { type CompareInput, type StageCompare, useCompare } from "./compare-panes.tsx";

type Published = { readonly slideId: string; readonly compare: StageCompare | null };

type CompareStore = {
  readonly get: () => Published | null;
  readonly set: (next: Published) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

function createCompareStore(): CompareStore {
  let published: Published | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => published,
    set: (next) => {
      published = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function CompareHost({
  slideId,
  input,
  store,
}: {
  slideId: string;
  input: CompareInput | null;
  store: CompareStore;
}) {
  const compare = useCompare(input);
  useLayoutEffect(() => store.set({ slideId, compare }), [slideId, compare, store]);
  return null;
}

function ComparePart({
  store,
  slideId,
  part,
}: {
  store: CompareStore;
  slideId: string;
  part: "home" | "panes";
}) {
  return useSyncExternalStore(store.subscribe, () => {
    const published = store.get();
    return published?.slideId === slideId ? published.compare?.[part] : null;
  });
}

export function useStageCompare(slideId: string): {
  store: CompareStore;
  compare: StageCompare | null;
} {
  const [store] = useState(createCompareStore);
  const read = () => store.get()?.compare ?? null;
  const layout = useSyncExternalStore(store.subscribe, () => read()?.layout ?? null);
  const drawn = useSyncExternalStore(store.subscribe, () => read()?.drawn ?? false);
  const leftSet = useSyncExternalStore(store.subscribe, () => read()?.leftSet);
  const compare = useMemo(
    () =>
      layout === null
        ? null
        : {
            layout,
            grid: gridOf(layout),
            drawn,
            leftSet,
            home: <ComparePart store={store} slideId={slideId} part="home" />,
            panes: <ComparePart store={store} slideId={slideId} part="panes" />,
            onLeave: () => store.get()?.compare?.onLeave(),
          },
    [store, slideId, layout, drawn, leftSet],
  );
  return { store, compare };
}
