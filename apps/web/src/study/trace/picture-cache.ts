import { isSlideEvent, type PictureMark, pictureOf } from "./slide-frames.ts";
import type { TraceEvent } from "./trace-model.ts";

export type PartLoader = (part: number) => Promise<TraceEvent[] | undefined>;

export type CachedPicture =
  | { state: "ready"; picture: Blob }
  | { state: "loading" }
  | { state: "missing" };

export type PictureCache = {
  want: (parts: readonly number[]) => void;
  picture: (mark: PictureMark) => CachedPicture;
  bytes: () => number;
  close: () => void;
};

export const pictureCacheBytes = 48 * 1024 * 1024;

const loadsAtOnce = 3;
const retryMs = 4000;

type Held = { pictures: (Blob | undefined)[]; bytes: number };

const blobOf = (event: TraceEvent): Blob | undefined => {
  const picture = pictureOf(event);
  if (picture === undefined) return undefined;
  const bytes = Uint8Array.from(atob(picture.base64), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: picture.type });
};

export function createPictureCache(options: {
  load: PartLoader;
  changed: () => void;
  limit?: number;
  now?: () => number;
}): PictureCache {
  const { load, changed, limit = pictureCacheBytes, now = () => performance.now() } = options;
  const held = new Map<number, Held>();
  const loading = new Set<number>();
  const failed = new Map<number, number>();
  let wanted: readonly number[] = [];
  let total = 0;
  let closed = false;

  const drop = (part: number) => {
    total -= held.get(part)?.bytes ?? 0;
    held.delete(part);
  };

  const trim = () => {
    for (const part of held.keys()) {
      if (total <= limit) return;
      if (part !== wanted[0]) drop(part);
    }
  };

  const keep = (part: number, events: readonly TraceEvent[]) => {
    const pictures = events.filter(isSlideEvent).map(blobOf);
    const bytes = pictures.reduce((sum, picture) => sum + (picture?.size ?? 0), 0);
    held.set(part, { pictures, bytes });
    total += bytes;
    trim();
  };

  const start = (part: number) => {
    loading.add(part);
    load(part)
      .then(
        (events) => {
          if (closed) return;
          if (events === undefined) failed.set(part, now());
          else {
            failed.delete(part);
            keep(part, events);
          }
        },
        () => {
          failed.set(part, now());
        },
      )
      .finally(() => {
        loading.delete(part);
        if (closed) return;
        next();
        changed();
      });
  };

  const idle = (part: number) =>
    !held.has(part) && !loading.has(part) && now() - (failed.get(part) ?? -retryMs) >= retryMs;

  const next = () => {
    for (const part of wanted) {
      if (loading.size >= loadsAtOnce) return;
      if (idle(part)) start(part);
    }
  };

  return {
    want: (parts) => {
      wanted = parts;
      for (const part of parts.toReversed()) {
        const found = held.get(part);
        if (found === undefined) continue;
        held.delete(part);
        held.set(part, found);
      }
      next();
    },
    picture: ({ part, n }) => {
      const found = held.get(part);
      if (found !== undefined) {
        const picture = found.pictures[n];
        return picture === undefined ? { state: "missing" } : { state: "ready", picture };
      }
      return { state: failed.has(part) && !loading.has(part) ? "missing" : "loading" };
    },
    bytes: () => total,
    close: () => {
      closed = true;
      held.clear();
      total = 0;
    },
  };
}
