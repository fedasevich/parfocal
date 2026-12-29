import { ApiError, type getOpinionResponse, type Opinion } from "@parfocal/api-client";
import { notifyManager, type QueryClient, type QueryKey } from "@tanstack/react-query";

export type OpinionSender = (
  answers: Record<string, unknown>,
  version: string | null,
) => Promise<Opinion>;

export type OpinionQueueStatus = {
  readonly saving: boolean;
  readonly failed: boolean;
  readonly reloads: number;
  readonly edits: Readonly<Record<string, string>>;
};

export type OpinionQueue = {
  readonly save: (key: string, value: unknown, shown: string) => void;
  readonly retry: () => void;
  readonly flush: () => Promise<boolean>;
  readonly status: () => OpinionQueueStatus;
  readonly subscribe: (listener: () => void) => () => void;
};

type QueueOptions = {
  readonly queryClient: QueryClient;
  readonly queryKey: QueryKey;
  readonly send: OpinionSender;
  readonly page?: EventTarget | undefined;
  readonly onSaved?: () => void;
  readonly onReloaded?: () => void;
};

export function createOpinionQueue({
  queryClient,
  queryKey,
  send,
  page = typeof window === "undefined" ? undefined : window,
  onSaved = () => undefined,
  onReloaded = () => undefined,
}: QueueOptions): OpinionQueue {
  const listeners = new Set<() => void>();
  const pending = new Map<string, unknown>();
  const failed = new Map<string, unknown>();
  const waiters: ((ok: boolean) => void)[] = [];
  let edits: Record<string, string> = {};
  let inFlight = false;
  let reloads = 0;
  let version: string | undefined;
  let confirmed: Opinion | undefined;
  let watching = false;
  let snapshot: OpinionQueueStatus = { saving: false, failed: false, reloads, edits };

  const cached = () => {
    const data = queryClient.getQueryData<getOpinionResponse>(queryKey);
    return data?.status === 200 ? data.data : undefined;
  };

  const show = (next: (opinion: Opinion) => Opinion) =>
    queryClient.setQueryData<getOpinionResponse>(queryKey, (old) =>
      old?.status === 200 ? { ...old, data: next(old.data) } : old,
    );

  const warn = (event: Event) => event.preventDefault();
  const resume = () => retry();

  const watch = (unsaved: boolean) => {
    if (unsaved === watching) return;
    watching = unsaved;
    if (unsaved) {
      page?.addEventListener("beforeunload", warn);
      page?.addEventListener("online", resume);
    } else {
      page?.removeEventListener("beforeunload", warn);
      page?.removeEventListener("online", resume);
    }
  };

  const publish = () => {
    const saving = inFlight || pending.size > 0;
    watch(saving || failed.size > 0);
    if (
      snapshot.saving === saving &&
      snapshot.failed === failed.size > 0 &&
      snapshot.reloads === reloads &&
      snapshot.edits === edits
    )
      return;
    snapshot = { saving, failed: failed.size > 0, reloads, edits };
    for (const listener of listeners) listener();
  };

  const dropSavedEdits = () =>
    notifyManager.schedule(() => {
      if (inFlight) return;
      const kept = Object.entries(edits).filter(([key]) => pending.has(key) || failed.has(key));
      if (kept.length === Object.keys(edits).length) return;
      edits = Object.fromEntries(kept);
      publish();
    });

  const reload = async () => {
    pending.clear();
    failed.clear();
    edits = {};
    version = undefined;
    const known = confirmed;
    if (known !== undefined) show(() => known);
    publish();
    await queryClient.invalidateQueries({ queryKey, exact: true });
    reloads += 1;
    onReloaded();
  };

  const drain = async () => {
    if (inFlight) return;
    inFlight = true;
    publish();
    let reloaded = false;
    while (pending.size > 0) {
      const batch = Object.fromEntries(pending);
      pending.clear();
      try {
        const saved = await send(batch, version ?? cached()?.version ?? null);
        version = saved.version;
        confirmed = saved;
        for (const key of Object.keys(batch)) failed.delete(key);
        onSaved();
        if (pending.size === 0) show(() => saved);
      } catch (error) {
        if (error instanceof ApiError && error.problem?.code === "opinion-changed") {
          reloaded = true;
          await reload();
          continue;
        }
        for (const [key, value] of Object.entries(batch)) {
          if (!pending.has(key)) failed.set(key, value);
        }
      }
      publish();
    }
    inFlight = false;
    if (failed.size === 0 && cached() !== undefined) version = undefined;
    dropSavedEdits();
    publish();
    for (const resolve of waiters.splice(0)) resolve(!reloaded && failed.size === 0);
    if (failed.size === 0) void queryClient.invalidateQueries({ queryKey, exact: true });
  };

  const save = (key: string, value: unknown, shown: string) => {
    if (!inFlight && failed.size === 0) confirmed = cached();
    void queryClient.cancelQueries({ queryKey, exact: true });
    pending.set(key, value);
    edits = { ...edits, [key]: shown };
    show((opinion) => {
      const answers: Record<string, unknown> = { ...opinion.answers, [key]: value };
      if (value === null) delete answers[key];
      return { ...opinion, answers };
    });
    publish();
    void drain();
  };

  const retry = () => {
    if (failed.size === 0) return;
    for (const [key, value] of failed) {
      if (!pending.has(key)) pending.set(key, value);
    }
    void drain();
  };

  const flush = () => {
    retry();
    if (!inFlight && pending.size === 0) return Promise.resolve(failed.size === 0);
    return new Promise<boolean>((resolve) => {
      waiters.push(resolve);
    });
  };

  return {
    save,
    retry,
    flush,
    status: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
