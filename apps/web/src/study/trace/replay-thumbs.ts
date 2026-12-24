import { slideThumbUrl, studySlideThumbUrl } from "../../screens/slide-thumb-url.ts";

const recorded = new RegExp(slideThumbUrl("([0-9a-f-]{36})"), "g");

export function withStudyThumbs<T>(event: T): T {
  const text = JSON.stringify(event);
  const shown = text.replace(recorded, (_url, slideId: string) => studySlideThumbUrl(slideId));
  return shown === text ? event : (JSON.parse(shown) as T);
}
