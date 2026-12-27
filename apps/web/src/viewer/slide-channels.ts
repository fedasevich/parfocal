import { useCallback, useSyncExternalStore } from "react";
import { createDeviceStore } from "../shell/device.ts";
import { type ChannelDisplay, startsVisible, type VivChannelLevels } from "./viewer-engine.ts";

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
const lowShare = 0.1;
const highShare = 0.998;
const narrowest = 8;
const white: Rgb = [255, 255, 255];

export function spreadOf(samples: ArrayLike<number>): ChannelSpread {
  const sorted = Float64Array.from(samples)
    .filter((sample) => sample > 0)
    .sort();
  const last = sorted.length - 1;
  const at = (share: number) => sorted[Math.max(0, Math.round(last * share))] ?? 0;
  const low = at(lowShare);
  return { low, high: Math.max(low + narrowest, at(highShare)), max: at(1) };
}

export function channelView(
  channel: ChannelInFile,
  index: number,
  choice: ChannelChoice | undefined,
  spread: ChannelSpread | undefined,
  sampleTop: number,
  count = 1,
): ChannelView {
  const measured: ChannelRange | null =
    spread === undefined || (sampleTop <= 255 && count === 1)
      ? null
      : [spread.low, Math.min(sampleTop, spread.high)];
  const range = choice?.range ?? channel.window ?? measured ?? [0, sampleTop];
  const wanted =
    spread === undefined || measured === null
      ? sampleTop
      : Math.ceil(Math.min(spread.max * 1.25, spread.high * 2));
  return {
    id: `channel-${index}`,
    name: channel.name,
    visible: choice?.visible ?? startsVisible(index, count),
    color: choice?.color ?? channel.color ?? white,
    range,
    top: Math.min(sampleTop, Math.max(wanted, Math.ceil(range[1]), 1)),
  };
}

export const displayOf = (views: readonly ChannelView[]): ChannelDisplay[] =>
  views.map(({ visible, color, range }) => ({ visible, color, contrast: range }));

export const freeColor = (palette: readonly Rgb[], own: Rgb, taken: readonly Rgb[]): Rgb => {
  const isTaken = (color: Rgb) =>
    taken.some((other) => other.every((part, at) => part === color[at]));
  return isTaken(own) ? (palette.find((color) => !isTaken(color)) ?? own) : own;
};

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

const kept = createDeviceStore(storageKey, parseKept);
const noChoices: readonly ChannelChoice[] = [];

export function useChannelChoices(
  slideId: string,
): [readonly ChannelChoice[], (choices: readonly ChannelChoice[] | null) => void] {
  const choices = useSyncExternalStore(kept.subscribe, () => kept.read()[slideId] ?? noChoices);
  const choose = useCallback(
    (next: readonly ChannelChoice[] | null) => kept.set(withChoices(kept.read(), slideId, next)),
    [slideId],
  );
  return [choices, choose];
}
