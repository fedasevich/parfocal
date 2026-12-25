const reloadKey = "parfocal.stale-chunk-reload";
const retryAfterMs = 60_000;
const settleAfterDropMs = 10_000;
const loadAgainAfterMs = 1000;

type ReloadPlace = {
  readonly storage: Pick<Storage, "getItem" | "setItem">;
  readonly now: () => number;
  readonly reload: () => void;
  readonly dropped?: () => boolean;
};

let connectionChangedAt = Number.NEGATIVE_INFINITY;

export const connectionDropped = (online: boolean, changedAt: number, now: number): boolean =>
  !online || now - changedAt < settleAfterDropMs;

const droppedNow = () =>
  connectionDropped(globalThis.navigator.onLine, connectionChangedAt, Date.now());

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function reloadForStaleChunk(place: ReloadPlace): boolean {
  if (place.dropped?.() === true) return false;
  const last = Number(place.storage.getItem(reloadKey) ?? 0);
  if (place.now() - last < retryAfterMs) return false;
  place.storage.setItem(reloadKey, String(place.now()));
  place.reload();
  return true;
}

export async function loadThroughDrops<Loaded>(
  load: () => Promise<Loaded>,
  dropped: () => boolean = droppedNow,
  pause: () => Promise<void> = () => wait(loadAgainAfterMs),
): Promise<Loaded> {
  for (;;) {
    try {
      return await load();
    } catch (error) {
      if (!dropped()) throw error;
      await pause();
    }
  }
}

export function reloadOnStaleChunks(target: Window) {
  for (const change of ["offline", "online"]) {
    target.addEventListener(change, () => {
      connectionChangedAt = Date.now();
    });
  }
  target.addEventListener("vite:preloadError", (event) => {
    const reloaded = reloadForStaleChunk({
      storage: target.sessionStorage,
      now: () => Date.now(),
      reload: () => target.location.reload(),
      dropped: droppedNow,
    });
    if (reloaded) event.preventDefault();
  });
}
