import type { SlideArea } from "../camera/camera.ts";
import { cachedFetch } from "../decode/byte-relay.ts";
import { defaultOpeningReadSize, type RangeCache, rangeCacheFor } from "../decode/range-cache.ts";
import { systemTimers } from "../engine/scheduling.ts";
import type { EngineSlide, SlideOpener, SlideRef } from "../engine/types.ts";
import {
  createDefaultPixelSourceRegistry,
  type PixelSourceRegistry,
} from "../pixel-source/registry.ts";
import { scaleSourceOf } from "../pixel-source/tiff/scale.ts";
import type { OpenRequest, PixelSource } from "../pixel-source/types.ts";
import { fetchTissueBox } from "./tissue-box.ts";

export interface PixelSlide extends EngineSlide {
  readonly source: PixelSource;
  readonly opened: OpenRequest | null;
  readonly bytes: RangeCache | null;
}

export type PixelSlideRequest = OpenRequest & {
  readonly tissue?: SlideArea | null;
  readonly tissueUrl?: string | URL;
};

export type OpenRequestResolver = (ref: SlideRef) => PixelSlideRequest | Promise<PixelSlideRequest>;

export function pixelSlide(
  id: string,
  source: PixelSource,
  opened: OpenRequest | null = null,
  bytes: RangeCache | null = null,
  tissue: SlideArea | null = null,
): PixelSlide {
  const [base] = source.levels;
  if (base === undefined) throw new Error(`Slide ${id} has no levels`);
  return {
    id,
    width: base.width,
    height: base.height,
    micronsPerPixel: source.micronsPerPixel?.x ?? null,
    scaleSource: scaleSourceOf(source.scaleSource, source.micronsPerPixel),
    tissue,
    source,
    opened,
    bytes,
    close: () => {
      source.close();
      bytes?.clear();
    },
  };
}

export const tissueWaitMs = 1000;

function within<Value>(value: Promise<Value>, ms: number): Promise<Value | null> {
  return new Promise((resolve, reject) => {
    const cancel = systemTimers.after(() => resolve(null), ms);
    value.then(resolve, reject).finally(cancel);
  });
}

export function createPixelSlideOpener(
  resolve: OpenRequestResolver,
  registry: PixelSourceRegistry = createDefaultPixelSourceRegistry(),
): SlideOpener<PixelSlide> {
  return async (ref, signal) => {
    const { tissue, tissueUrl, ...request } = await resolve(ref);
    const bytes = rangeCacheFor(request, { openingReadSize: defaultOpeningReadSize });
    const stored =
      tissue !== undefined || tissueUrl === undefined
        ? Promise.resolve(tissue ?? null)
        : fetchTissueBox({
            url: tissueUrl,
            signal,
            ...(request.baseUrl === undefined ? {} : { baseUrl: request.baseUrl }),
            ...(request.fetch === undefined ? {} : { fetch: request.fetch }),
          });
    const source = await registry.open({ ...request, fetch: cachedFetch(bytes), signal });
    const box = await within(stored, tissueWaitMs);
    bytes.opened();
    if (signal.aborted) {
      source.close();
      signal.throwIfAborted();
    }
    return pixelSlide(ref.id, source, request, bytes, box);
  };
}
