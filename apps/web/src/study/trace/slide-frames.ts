import type { TraceBatch, TraceEvent } from "./trace-model.ts";

export type SlidePicture = { type: string; base64: string };
export type PictureMark = { at: number; canvas: number; part: number; n: number };

type Json = Record<string, unknown>;

export const picturesStoppedTag = "pictures-stopped";

const customEvent = 5;

const record = (value: unknown): Json =>
  typeof value === "object" && value !== null ? (value as Json) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export const isSlideEvent = (event: TraceEvent): boolean =>
  event.k === "screen" && event.event.type === 3 && record(event.event.data)["source"] === 9;

export const canvasOf = (event: TraceEvent): number =>
  event.k === "screen" ? Number(record(event.event.data)["id"]) : -1;

export function pictureOf(event: TraceEvent): SlidePicture | undefined {
  if (event.k !== "screen") return undefined;
  const draw = list(record(event.event.data)["commands"])
    .map(record)
    .find((entry) => entry["property"] === "drawImage");
  const blob = record(list(record(list(draw?.["args"])[0])["args"])[0]);
  const base64 = record(list(blob["data"])[0])["base64"];
  if (typeof base64 !== "string") return undefined;
  return { type: typeof blob["type"] === "string" ? blob["type"] : "image/webp", base64 };
}

export function withoutPictures(batch: TraceBatch): TraceBatch {
  let n = 0;
  return {
    ...batch,
    events: batch.events.map((event) => {
      if (!isSlideEvent(event)) return event;
      n += 1;
      return { t: event.t, k: "picture", canvas: canvasOf(event), part: batch.index, n: n - 1 };
    }),
  };
}

export function withoutRepeatedMarks(batches: readonly TraceBatch[]): TraceBatch[] {
  const named = new Set<number>();
  for (const batch of batches)
    for (const event of batch.events)
      if (event.k === "picture" && event.part !== batch.index) named.add(event.part);
  return batches.map((batch) =>
    named.has(batch.index)
      ? { ...batch, events: batch.events.filter((event) => event.k !== "picture") }
      : batch,
  );
}

export function pictureMarks(events: readonly TraceEvent[]): PictureMark[] {
  const origin = events[0]?.t ?? 0;
  return events.flatMap((event) =>
    event.k === "picture"
      ? [{ at: event.t - origin, canvas: event.canvas, part: event.part, n: event.n }]
      : [],
  );
}

export function picturesStopped(events: readonly TraceEvent[]): number[] {
  const origin = events[0]?.t ?? 0;
  return events.flatMap((event) =>
    event.k === "screen" &&
    event.event.type === customEvent &&
    record(event.event.data)["tag"] === picturesStoppedTag
      ? [event.t - origin]
      : [],
  );
}

const lastLoad = (loads: readonly number[], time: number): number =>
  loads.findLast((at) => at <= time) ?? 0;

export const stoppedAt = (
  stops: readonly number[],
  loads: readonly number[],
  time: number,
): boolean => stops.some((at) => at <= time && at >= lastLoad(loads, time));

export function marksAt(
  marks: readonly PictureMark[],
  loads: readonly number[],
  time: number,
): PictureMark[] {
  const since = lastLoad(loads, time);
  const current = new Map<number, PictureMark>();
  for (const mark of marks) {
    if (mark.at > time) break;
    if (mark.at >= since) current.set(mark.canvas, mark);
  }
  return [...current.values()];
}

export function partsAhead(
  marks: readonly PictureMark[],
  time: number,
  aheadMs: number,
  most: number,
): number[] {
  const parts = new Set<number>();
  for (const mark of marks) {
    if (mark.at <= time) continue;
    if (mark.at > time + aheadMs || parts.size >= most) break;
    parts.add(mark.part);
  }
  return [...parts];
}
