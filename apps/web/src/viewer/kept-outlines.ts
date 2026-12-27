import { useSyncExternalStore } from "react";
import type { Ring } from "../annotations/ai-edit.ts";

export type KeptSketch = { readonly alone: boolean; readonly points: Ring };

export type KeptOutline = {
  readonly object: string;
  readonly ring: Ring;
  readonly at: string;
  readonly sending: boolean;
  readonly sketch?: KeptSketch;
};

export type OutlineStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const storageKey = "parfocal.outline-drafts";
const mostKept = 20;

type Stored = Readonly<Record<string, KeptOutline>>;

const none: readonly KeptOutline[] = [];

const deviceStorage = (): OutlineStorage | undefined => {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
};

const isPath = (value: unknown, fewest: number): value is Ring =>
  Array.isArray(value) &&
  value.length >= fewest &&
  value.every(
    (point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite),
  );

const isSketch = (value: unknown): value is KeptSketch => {
  if (typeof value !== "object" || value === null) return false;
  const { alone, points } = value as Partial<Record<keyof KeptSketch, unknown>>;
  return typeof alone === "boolean" && isPath(points, 1);
};

const isKept = (value: unknown): value is KeptOutline => {
  if (typeof value !== "object" || value === null) return false;
  const { object, ring, at, sketch } = value as Partial<Record<keyof KeptOutline, unknown>>;
  if (typeof object !== "string" || typeof at !== "string") return false;
  return sketch === undefined ? isPath(ring, 3) : isPath(ring, 0) && isSketch(sketch);
};

const parsed = (raw: string | null): Stored => {
  try {
    const all: unknown = JSON.parse(raw ?? "{}");
    if (typeof all !== "object" || all === null) return {};
    return Object.fromEntries(Object.entries(all).filter(([, item]) => isKept(item)));
  } catch {
    return {};
  }
};

export function createKeptOutlines(storage: () => OutlineStorage | undefined = deviceStorage) {
  const listeners = new Set<() => void>();
  let raw: string | null = null;
  let all: Stored = {};
  const views = new Map<string, readonly KeptOutline[]>();

  const read = (): Stored => {
    let now: string | null = raw;
    try {
      now = storage()?.getItem(storageKey) ?? null;
    } catch {
      return all;
    }
    if (now !== raw) {
      raw = now;
      all = parsed(now);
      views.clear();
    }
    return all;
  };

  const write = (next: Stored) => {
    const newest = Object.entries(next)
      .sort(([, left], [, right]) => right.at.localeCompare(left.at))
      .slice(0, mostKept);
    try {
      if (newest.length === 0) storage()?.removeItem(storageKey);
      else storage()?.setItem(storageKey, JSON.stringify(Object.fromEntries(newest)));
    } catch {
      return;
    } finally {
      for (const listener of listeners) listener();
    }
  };

  const slot = (place: string, object: string) => `${place}|${object}`;

  const change = (place: string, picks: (item: KeptOutline) => KeptOutline | null) => {
    const before = read();
    let changed = false;
    const next = Object.fromEntries(
      Object.entries(before).flatMap(([key, item]) => {
        if (key !== slot(place, item.object)) return [[key, item]];
        const after = picks(item);
        if (after !== item) changed = true;
        return after === null ? [] : [[key, after]];
      }),
    );
    if (changed) write(next);
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    of: (place: string): readonly KeptOutline[] => {
      const stored = read();
      const known = views.get(place);
      if (known !== undefined) return known;
      const found = Object.entries(stored)
        .filter(([key, item]) => key === slot(place, item.object))
        .map(([, item]) => item);
      const view = found.length === 0 ? none : found;
      views.set(place, view);
      return view;
    },
    keep: (
      place: string,
      object: string,
      ring: Ring,
      sketch?: KeptSketch,
      at = new Date().toISOString(),
    ) =>
      write({
        ...read(),
        [slot(place, object)]: {
          object,
          ring,
          at,
          sending: false,
          ...(sketch === undefined ? {} : { sketch }),
        },
      }),
    send: (place: string, object: string) =>
      change(place, (item) => (item.object === object ? { ...item, sending: true } : item)),
    refuse: (place: string, object: string) =>
      change(place, (item) =>
        item.object === object && item.sending ? { ...item, sending: false } : item,
      ),
    settle: (place: string) => change(place, (item) => (item.sending ? null : item)),
    drop: (place: string, object: string) =>
      change(place, (item) => (item.object === object ? null : item)),
  };
}

export const keptOutlines = createKeptOutlines();

export const useKeptOutlines = (place: string): readonly KeptOutline[] =>
  useSyncExternalStore(keptOutlines.subscribe, () => keptOutlines.of(place));
