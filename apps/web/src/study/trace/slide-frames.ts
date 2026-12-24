import type { TraceEvent } from "./trace-model.ts";

export type SlideFrame = { at: number; canvas: number; type: string; base64: string };

type Json = Record<string, unknown>;

const record = (value: unknown): Json =>
  typeof value === "object" && value !== null ? (value as Json) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export const isSlideEvent = (event: TraceEvent): boolean =>
  event.k === "screen" && event.event.type === 3 && record(event.event.data)["source"] === 9;

export function slideFrames(events: readonly TraceEvent[]): SlideFrame[] {
  const origin = events[0]?.t ?? 0;
  return events.flatMap((event) => {
    if (event.k !== "screen" || !isSlideEvent(event)) return [];
    const data = record(event.event.data);
    const draw = list(data["commands"])
      .map(record)
      .find((entry) => entry["property"] === "drawImage");
    const blob = record(list(record(list(draw?.["args"])[0])["args"])[0]);
    const base64 = record(list(blob["data"])[0])["base64"];
    if (typeof base64 !== "string") return [];
    return [
      {
        at: event.t - origin,
        canvas: Number(data["id"]),
        type: typeof blob["type"] === "string" ? blob["type"] : "image/webp",
        base64,
      },
    ];
  });
}

export function framesAt(
  frames: readonly SlideFrame[],
  loads: readonly number[],
  time: number,
): SlideFrame[] {
  const since = loads.filter((at) => at <= time).at(-1) ?? 0;
  const current = new Map<number, SlideFrame>();
  for (const frame of frames) {
    if (frame.at > time) break;
    if (frame.at >= since) current.set(frame.canvas, frame);
  }
  return [...current.values()];
}
