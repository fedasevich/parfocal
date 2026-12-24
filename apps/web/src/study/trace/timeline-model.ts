import type { ReplayTask } from "../console-model.ts";
import { startOf, type TraceEvent } from "./trace-model.ts";

export type Segment = {
  from: number;
  to: number;
  task: ReplayTask | undefined;
  before: ReplayTask | undefined;
  after: ReplayTask | undefined;
};

export const shortestGapMs = 250;

export function segmentsOf(steps: readonly ReplayTask[], total: number): Segment[] {
  const segments: Segment[] = [];
  let at = 0;
  let before: ReplayTask | undefined;
  for (const step of steps) {
    if (step.span.from - at >= shortestGapMs)
      segments.push({ from: at, to: step.span.from, task: undefined, before, after: step });
    segments.push({
      from: step.span.from,
      to: step.span.to,
      task: step,
      before: undefined,
      after: undefined,
    });
    at = step.span.to;
    before = step;
  }
  if (total - at >= shortestGapMs || segments.length === 0)
    segments.push({ from: at, to: total, task: undefined, before, after: undefined });
  return segments;
}

export function segmentAt(segments: readonly Segment[], time: number): Segment | undefined {
  return segments.find((segment) => time >= segment.from && time < segment.to) ?? segments.at(-1);
}

const tickSteps = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
const mostTicks = 10;

export function timeTicks(total: number): number[] {
  const step = (tickSteps.find((entry) => total / (entry * 1000) <= mostTicks) ?? 7200) * 1000;
  return Array.from({ length: Math.floor(total / step) + 1 }, (_, index) => index * step);
}

export type NamedGap = { letter: string; segment: Segment };

export const namedGaps = (segments: readonly Segment[]): NamedGap[] =>
  segments
    .filter((segment) => segment.task === undefined)
    .map((segment, index) => ({ letter: gapLetter(index), segment }));

const gapLetter = (index: number): string =>
  `${index < 26 ? "" : gapLetter(Math.floor(index / 26) - 1)}${String.fromCharCode(65 + (index % 26))}`;

export type Stretch = { from: number; to: number };

export const idleMs = 5000;
const idleEdgeMs = 1000;

const active = new Set<TraceEvent["k"]>([
  "move",
  "click",
  "key",
  "camera",
  "load",
  "route",
  "task",
]);

export function idleStretches(events: readonly TraceEvent[], total: number): Stretch[] {
  const origin = startOf(events);
  const stretches: Stretch[] = [];
  let last = 0;
  const close = (at: number) => {
    if (at - last >= idleMs) stretches.push({ from: last + idleEdgeMs, to: at - idleEdgeMs });
    last = at;
  };
  for (const event of events) if (active.has(event.k)) close(event.t - origin);
  close(total);
  return stretches;
}

export const skipIdle = (stretches: readonly Stretch[], time: number): number =>
  stretches.find((stretch) => time >= stretch.from && time < stretch.to)?.to ?? time;

export type PressedKey = { at: number; key: string };

export function keysAt(events: readonly TraceEvent[], time: number, windowMs = 900): PressedKey[] {
  const origin = startOf(events);
  return events.flatMap((event) => {
    const at = event.t - origin;
    return event.k === "key" && at <= time && time - at < windowMs ? [{ at, key: event.key }] : [];
  });
}

export function clockText(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
