import type { Thread } from "@parfocal/api-client";
import { useSyncExternalStore } from "react";

export type Reach =
  | { readonly kind: "object"; readonly id: string; readonly still?: boolean }
  | { readonly kind: "layer"; readonly key: string }
  | { readonly kind: "anchor"; readonly anchor: Thread["anchor"] }
  | { readonly kind: "slide"; readonly slideId: string };

type Scoped = { readonly target: Reach; readonly slideId: string | null };

type Listener<T> = (value: T) => void;

function channel<T>() {
  const listeners = new Set<Listener<T>>();
  return {
    send: (value: T) => {
      for (const listener of listeners) listener(value);
    },
    listen: (listener: Listener<T>) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    get: () => value,
    set: (next: T) => {
      if (next === value) return;
      value = next;
      for (const listener of listeners) listener();
    },
    use: () => useSyncExternalStore(subscribe, () => value),
  };
}

const reaches = channel<Scoped>();
const layerComments = channel<string>();
const rowThreads = channel<string>();

export const requestRowThread = rowThreads.send;
export const onRowThread = rowThreads.listen;

export const reachMention = (target: Reach, slideId: string | null = null) =>
  reaches.send({ target, slideId });

export const onReach = (slideId: string | null, listener: (target: Reach) => void) =>
  reaches.listen((message) => {
    if (message.slideId === null || slideId === null || message.slideId === slideId) {
      listener(message.target);
    }
  });
export const requestLayerComment = layerComments.send;
export const onLayerComment = layerComments.listen;

export type LayerName = { readonly key: string; readonly name: string };

const noNames: readonly LayerName[] = [];
const names = store<readonly LayerName[]>(noNames);
const noCounts: ReadonlyMap<string, number> = new Map();
const counts = store<ReadonlyMap<string, number>>(noCounts);

const sameNames = (a: readonly LayerName[], b: readonly LayerName[]) =>
  a.length === b.length &&
  a.every((item, index) => item.key === b[index]?.key && item.name === b[index]?.name);

export function publishLayerNames(next: readonly LayerName[]) {
  if (!sameNames(names.get(), next)) names.set(next);
}

export const useLayerNames = names.use;
export const layerNames = names.get;

export function publishThreadCounts(next: ReadonlyMap<string, number>) {
  const before = counts.get();
  const same = before.size === next.size && [...next].every(([key, n]) => before.get(key) === n);
  if (!same) counts.set(next);
}

export const useThreadCounts = counts.use;

export type OpenThread = { readonly id: string; readonly where: "slide" | "tab" };

const openThread = store<OpenThread | null>(null);

export const openedThread = openThread.get;
export const setOpenedThread = openThread.set;
export const useOpenedThread = openThread.use;
