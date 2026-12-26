type DeviceStore<T> = {
  readonly read: () => T;
  readonly set: (next: T) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

export function createDeviceStore<T>(
  storageKey: string,
  parse: (text: string | null) => T,
): DeviceStore<T> {
  const remembered = (): T => {
    try {
      return parse(window.localStorage.getItem(storageKey));
    } catch {
      return parse(null);
    }
  };
  const listeners = new Set<() => void>();
  let current = remembered();
  const change = (next: T) => {
    if (next === current) return;
    current = next;
    for (const listener of listeners) listener();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (event) => {
      if (event.key === storageKey || event.key === null) change(remembered());
    });
  }
  return {
    read: () => current,
    set: (next) => {
      try {
        window.localStorage.setItem(
          storageKey,
          typeof next === "object" ? JSON.stringify(next) : String(next),
        );
      } catch {}
      change(next);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export const createDeviceNumber = (
  storageKey: string,
  { min, max, standard }: { min: number; max: number; standard: number },
): DeviceStore<number> =>
  createDeviceStore(storageKey, (text) => {
    const stored = Number(text);
    return Number.isFinite(stored) && stored >= min && stored <= max ? stored : standard;
  });

export function fileNameOf(response: Response, fallback: string): string {
  const header = response.headers.get("Content-Disposition") ?? "";
  return /filename="([^"]+)"/.exec(header)?.[1] ?? fallback;
}

export function saveBlob(blob: Blob, name: string): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
