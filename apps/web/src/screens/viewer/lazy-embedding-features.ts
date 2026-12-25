import type { ScalePresetId } from "../../aiseg/scale-presets.ts";
import { createEmbeddingFeatures, type EmbeddingServices } from "./embedding-features.ts";
import type { PooledFeaturesOf } from "./slide-learner.ts";

export type LoadedEmbeddingServices = {
  services: EmbeddingServices;
  failed?: () => boolean;
  close: () => void;
};

export type LazyEmbeddingOptions = {
  load: () => Promise<LoadedEmbeddingServices>;
  preset: ScalePresetId;
  ringOf: (object: string) => Float32Array | undefined;
  slideKey?: string;
};

export type LazyEmbeddingFeatures = {
  features: PooledFeaturesOf;
  close: () => void;
};

type LoadedSource = { source: PooledFeaturesOf; failed: () => boolean; close: () => void };

export function createLazyEmbeddingFeatures(options: LazyEmbeddingOptions): LazyEmbeddingFeatures {
  let loading: Promise<LoadedSource> | null = null;
  let closed = false;

  const start = () => {
    if (loading !== null) return loading;
    const started = options.load().then((loaded) => ({
      close: loaded.close,
      failed: loaded.failed ?? (() => false),
      source: createEmbeddingFeatures({
        services: loaded.services,
        preset: options.preset,
        ringOf: options.ringOf,
        ...(options.slideKey === undefined ? {} : { slideKey: options.slideKey }),
      }),
    }));
    loading = started;
    started.catch(() => {
      if (loading === started) loading = null;
    });
    return started;
  };

  const startWorking = async () => {
    const pending = start();
    const loaded = await pending;
    if (closed || !loaded.failed()) return loaded;
    if (loading === pending) {
      loading = null;
      loaded.close();
    }
    return start();
  };

  return {
    features: async (cells) => {
      if (closed) return new Map();
      const { source } = await startWorking();
      return closed ? new Map() : source(cells);
    },
    close: () => {
      closed = true;
      const pending = loading;
      loading = null;
      void pending?.then((loaded) => loaded.close()).catch(() => undefined);
    },
  };
}
