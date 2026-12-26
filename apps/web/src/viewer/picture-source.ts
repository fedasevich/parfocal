import type { ViewerModule } from "./magnification-control.tsx";
import type { RendererRoute, ViewerEngine } from "./viewer-engine.ts";

export type PictureSource = {
  readonly engine: ViewerEngine;
  readonly module: Pick<ViewerModule, "scaleBar">;
  readonly live: () => Pick<RendererRoute, "whenIdle" | "picture"> | null;
  readonly host: HTMLElement;
};

const sources = new Map<string, PictureSource>();

export function registerPictureSource(slideId: string, source: PictureSource): () => void {
  sources.set(slideId, source);
  return () => {
    if (sources.get(slideId) === source) sources.delete(slideId);
  };
}

export const pictureSourceOf = (slideId: string): PictureSource | null =>
  sources.get(slideId) ?? null;
