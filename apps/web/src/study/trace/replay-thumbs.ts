import { slideThumbUrl, studySlideThumbUrl } from "../../screens/slide-thumb-url.ts";

const recorded = new RegExp(slideThumbUrl("([0-9a-f-]{36})"), "g");

const pageEvents = new Set([2, 3]);

export function withStudyThumbs<T extends { type: number; data?: unknown }>(event: T): T {
  const source = (event.data as { source?: number } | undefined)?.source;
  if (!pageEvents.has(event.type) || (source ?? 0) !== 0) return event;
  const text = JSON.stringify(event);
  const shown = text.replace(recorded, (_url, slideId: string) => studySlideThumbUrl(slideId));
  return shown === text ? event : (JSON.parse(shown) as T);
}
