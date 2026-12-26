import { useCallback, useSyncExternalStore } from "react";
import type { ChannelDisplay, VivChannelLevels } from "./viewer-engine.ts";

export type Rgb = readonly [number, number, number];
export type ChannelRange = readonly [number, number];

export type ChannelChoice = {
  readonly visible?: boolean;
  readonly color?: Rgb;
  readonly range?: ChannelRange;
};

export type ChannelSpread = {
  readonly low: number;
  readonly high: number;
  readonly max: number;
};

export type ChannelInFile = VivChannelLevels["channels"][number];

export type ChannelView = {
  readonly id: string;
  readonly name: string;
  readonly visible: boolean;
  readonly color: Rgb;
  readonly range: ChannelRange;
  readonly top: number;
};

const storageKey = "parfocal.slide-channels";
const keptSlides = 20;
const lowShare = 0.01;
const highShare = 0.998;
const white: Rgb = [255, 255, 255];

export function spreadOf(samples: ArrayLike<number>): ChannelSpread {
  const sorted = Float64Array.from(samples).sort();
  const last = sorted.length - 1;
  const at = (share: number) => sorted[Math.max(0, Math.round(last * share))] ?? 0;
  const low = at(lowShare);
  return { low, high: Math.max(low + 1, at(highShare)), max: at(1) };
}

export function channelView(
  channel: ChannelInFile,
  index: number,
  choice: ChannelChoice | undefined,
  spread: ChannelSpread | undefined,
  sampleTop: number,
): ChannelView {
  const measured: ChannelRange | null =
    spread === undefined || sampleTop <= 255
      ? null
      : [spread.low, Math.min(sampleTop, spread.high)];
  const range = choice?.range ?? channel.window ?? measured ?? [0, sampleTop];
  const wanted =
    spread === undefined || sampleTop <= 255 ? sampleTop : Math.ceil(spread.max * 1.25);
  return {
    id: `channel-${index}`,
    name: channel.name,
    visible: choice?.visible ?? true,
    color: choice?.color ?? channel.color ?? white,
    range,
    top: Math.min(sampleTop, Math.max(wanted, Math.ceil(range[1]), 1)),
  };
}

export const displayOf = (views: readonly ChannelView[]): ChannelDisplay[] =>
  views.map(({ visible, color, range }) => ({ visible, color, contrast: range }));

type Kept = Readonly<Record<string, readonly ChannelChoice[]>>;

const isNumbers = (value: unknown, count: number): value is number[] =>
  Array.isArray(value) && value.length === count && value.every((item) => Number.isFinite(item));

function choiceFrom(value: unknown): ChannelChoice {
  if (typeof value !== "object" || value === null) return {};
  const { visible, color, range } = value as Record<string, unknown>;
  return {
    ...(typeof visible === "boolean" ? { visible } : {}),
    ...(isNumbers(color, 3) ? { color: color as unknown as Rgb } : {}),
    ...(isNumbers(range, 2) && (range[0] ?? 0) < (range[1] ?? 0)
      ? { range: range as unknown as ChannelRange }
      : {}),
  };
}

export function parseKept(text: string | null): Kept {
  try {
    const stored: unknown = JSON.parse(text ?? "{}");
    if (typeof stored !== "object" || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored).flatMap(([slideId, choices]) =>
        Array.isArray(choices) ? [[slideId, choices.map(choiceFrom)]] : [],
      ),
    );
  } catch {
    return {};
  }
}

export function withChoices(
  kept: Kept,
  slideId: string,
  choices: readonly ChannelChoice[] | null,
): Kept {
  const others = Object.entries(kept).filter(([id]) => id !== slideId);
  const next = choices === null ? others : [...others, [slideId, choices] as const];
  return Object.fromEntries(next.slice(-keptSlides));
}

function readStored(): Kept {
  try {
    return parseKept(window.localStorage.getItem(storageKey));
  } catch {
    return {};
  }
}

const listeners = new Set<() => void>();
let current: Kept | null = null;

const read = (): Kept => {
  current ??= readStored();
  return current;
};

const announce = () => {
  for (const listener of listeners) listener();
};

const onStorage = (event: StorageEvent) => {
  if (event.key !== storageKey && event.key !== null) return;
  current = null;
  announce();
};

const subscribe = (listener: () => void) => {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
};

const noChoices: readonly ChannelChoice[] = [];

export function useChannelChoices(
  slideId: string,
): [readonly ChannelChoice[], (choices: readonly ChannelChoice[] | null) => void] {
  const choices = useSyncExternalStore(subscribe, () => read()[slideId] ?? noChoices);
  const choose = useCallback(
    (next: readonly ChannelChoice[] | null) => {
      current = withChoices(read(), slideId, next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(current));
      } catch {
        return;
      } finally {
        announce();
      }
    },
    [slideId],
  );
  return [choices, choose];
}
