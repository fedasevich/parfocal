import { magnificationPresets, relativeZoomPresets } from "@parfocal/ui/lib/magnification-bar";
import type { ViewerEngine } from "./viewer-engine.ts";

export function jumpToPreset(engine: ViewerEngine, preset: number): void {
  if (engine.getSlide()?.micronsPerPixel != null) {
    engine.zoomToMagnification(preset);
    return;
  }
  const index = (magnificationPresets as readonly number[]).indexOf(preset);
  const screenPerSlide = relativeZoomPresets[index];
  if (screenPerSlide !== undefined) engine.zoomTo(Math.log2(screenPerSlide));
}

export function jumpToScreenScale(engine: ViewerEngine, screenPerSlide: number): void {
  engine.zoomTo(Math.log2(screenPerSlide));
}
