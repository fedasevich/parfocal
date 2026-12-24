import type { ScreenEvent } from "./screen-mask.ts";
import { picturesStoppedTag } from "./slide-frames.ts";

export const slideCharactersPerRecording = 400_000_000;

const customEvent = 5;

const isSlideFrame = (event: ScreenEvent): boolean =>
  event.type === 3 && (event.data as { source?: number } | undefined)?.source === 9;

export function slideFrameBudget(
  limit = slideCharactersPerRecording,
): (event: ScreenEvent) => ScreenEvent | undefined {
  let used = 0;
  let stopped = false;
  return (event) => {
    if (!isSlideFrame(event)) return event;
    if (stopped) return undefined;
    used += JSON.stringify(event).length;
    if (used <= limit) return event;
    stopped = true;
    return {
      type: customEvent,
      timestamp: event.timestamp,
      data: { tag: picturesStoppedTag, payload: {} },
    };
  };
}
