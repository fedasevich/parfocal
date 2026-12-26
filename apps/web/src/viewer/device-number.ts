type DeviceNumber = {
  readonly read: () => number;
  readonly set: (next: number) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

export function createDeviceNumber(
  storageKey: string,
  { min, max, standard }: { min: number; max: number; standard: number },
): DeviceNumber {
  const remembered = (): number => {
    try {
      const stored = Number(window.localStorage.getItem(storageKey));
      return Number.isFinite(stored) && stored >= min && stored <= max ? stored : standard;
    } catch {
      return standard;
    }
  };
  const listeners = new Set<() => void>();
  let current = remembered();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (event) => {
      if (event.key !== storageKey && event.key !== null) return;
      const next = remembered();
      if (next === current) return;
      current = next;
      notify();
    });
  }
  return {
    read: () => current,
    set: (next) => {
      current = next;
      try {
        window.localStorage.setItem(storageKey, String(next));
      } catch {
        return;
      } finally {
        notify();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
