import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query";

export type CachedRead<T> = { readonly status: number; readonly data: T };

export type OptimisticWrite<T> = {
  readonly patch: (data: T) => T;
  readonly send: () => Promise<{ readonly status: number }>;
};

export type OptimisticStatus = {
  readonly waiting: number;
  readonly failed: number;
};

export type OptimisticQueue<T> = {
  readonly push: (write: OptimisticWrite<T>) => Promise<boolean>;
  readonly retry: () => void;
  readonly discard: () => void;
  readonly status: () => OptimisticStatus;
  readonly subscribe: (listener: () => void) => () => void;
};

export const idleSaves: OptimisticStatus = { waiting: 0, failed: 0 };

type Entry<T> = { readonly write: OptimisticWrite<T>; readonly done: (saved: boolean) => void };

const fold = <T>(base: T, writes: readonly OptimisticWrite<T>[]) =>
  writes.reduce((data, write) => write.patch(data), base);

export function createOptimisticQueue<T>(
  queryClient: QueryClient,
  key: QueryKey,
  dependents: readonly QueryKey[] = [],
): OptimisticQueue<T> {
  const keyHash = hashKey(key);
  const waiting: Entry<T>[] = [];
  const listeners = new Set<() => void>();
  let inFlight: Entry<T> | null = null;
  let confirmed: OptimisticWrite<T>[] = [];
  let failed: OptimisticWrite<T>[] = [];
  let base: CachedRead<T> | null = null;
  let snapshot: OptimisticStatus = idleSaves;

  const unsent = () => (inFlight === null ? waiting : [inFlight, ...waiting]);

  const publish = () => {
    const next = { waiting: unsent().length, failed: failed.length };
    if (next.waiting === snapshot.waiting && next.failed === snapshot.failed) return;
    snapshot = next;
    for (const listener of listeners) listener();
  };

  const show = (from: CachedRead<T>, writes: readonly OptimisticWrite<T>[]) => {
    queryClient.setQueryData<CachedRead<T>>(key, { ...from, data: fold(from.data, writes) });
  };

  const current = () => queryClient.getQueryData<CachedRead<T>>(key);

  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.query.queryHash !== keyHash) return;
    if (event.action.type !== "success" || event.action.manual) return;
    const fetched = current();
    if (fetched === undefined || fetched.status !== 200) return;
    if (unsent().length === 0) return;
    base = fetched;
    confirmed = [];
    show(
      fetched,
      unsent().map((entry) => entry.write),
    );
  });

  const drain = async () => {
    if (inFlight !== null) return;
    while (waiting.length > 0) {
      const entry = waiting.shift();
      if (entry === undefined) break;
      inFlight = entry;
      publish();
      let ok = true;
      try {
        const response = await entry.write.send();
        ok = response.status < 400;
      } catch {
        ok = false;
      }
      inFlight = null;
      if (ok) {
        confirmed.push(entry.write);
      } else {
        failed.push(entry.write);
        if (base !== null) show(base, [...confirmed, ...waiting.map((item) => item.write)]);
      }
      entry.done(ok);
    }
    publish();
    base = null;
    confirmed = [];
    for (const queryKey of [key, ...dependents]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  const push = (write: OptimisticWrite<T>) =>
    new Promise<boolean>((done) => {
      void queryClient.cancelQueries({ queryKey: key, exact: true });
      const now = current();
      if (now === undefined || now.status !== 200) {
        done(false);
        return;
      }
      if (base === null) base = now;
      show(now, [write]);
      waiting.push({ write, done });
      publish();
      void drain();
    });

  const retry = () => {
    const again = failed;
    failed = [];
    publish();
    for (const write of again) void push(write);
  };

  const discard = () => {
    failed = [];
    publish();
  };

  return {
    push,
    retry,
    discard,
    status: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
