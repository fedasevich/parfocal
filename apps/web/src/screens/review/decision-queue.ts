import type {
  listDecisionsResponse,
  ReviewDecision,
  ReviewDecisionDraft,
  ReviewObject,
} from "@parfocal/api-client";
import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { apiStyleOf, type Count, type ReviewStyle, storedValueOf } from "./decision-mapping.ts";

export type BatchDecisionItem = {
  readonly object: string;
  readonly draft: ReviewDecisionDraft;
  readonly shown: ReviewDecision;
};

export type DecisionWrite =
  | {
      readonly kind: "save";
      readonly object: string;
      readonly draft: ReviewDecisionDraft;
      readonly shown: ReviewDecision;
    }
  | { readonly kind: "clear"; readonly object: string }
  | { readonly kind: "save-batch"; readonly items: readonly BatchDecisionItem[] }
  | { readonly kind: "clear-batch"; readonly objects: readonly string[] };

export type DecisionSender = {
  readonly save: (object: string, draft: ReviewDecisionDraft) => Promise<ReviewDecision>;
  readonly clear: (object: string) => Promise<void>;
  readonly saveBatch?: (
    items: readonly { readonly object: string; readonly draft: ReviewDecisionDraft }[],
  ) => Promise<ReviewDecision[]>;
  readonly clearBatch?: (objects: readonly string[]) => Promise<void>;
};

export type DecisionPhase = "idle" | "saving" | "saved" | "failed";

export type DecisionQueueStatus = {
  readonly phase: DecisionPhase;
  readonly waiting: number;
  readonly failed: number;
};

export type DecisionQueue = {
  readonly push: (write: DecisionWrite) => Promise<boolean>;
  readonly retry: () => void;
  readonly discard: () => void;
  readonly whenDrained: () => Promise<boolean>;
  readonly status: () => DecisionQueueStatus;
  readonly subscribe: (listener: () => void) => () => void;
  readonly onFailed: (listener: (object: string) => void) => () => void;
};

export const idleDecisions: DecisionQueueStatus = { phase: "idle", waiting: 0, failed: 0 };

export function withDecision(
  list: readonly ReviewDecision[],
  object: string,
  shown: ReviewDecision | null,
): ReviewDecision[] {
  const at = list.findIndex((item) => item.object === object);
  if (shown === null) return at < 0 ? [...list] : list.filter((item) => item.object !== object);
  if (at < 0) return [...list, shown];
  return list.map((item, index) => (index === at ? shown : item));
}

export function shownDecision(
  object: string,
  item: Pick<ReviewObject, "kind" | "number"> | undefined,
  previous: ReviewDecision | undefined,
  style: ReviewStyle,
  raw: string,
  value: Count,
  draft: ReviewDecisionDraft,
): ReviewDecision {
  return {
    ...previous,
    object,
    kind: item?.kind ?? previous?.kind ?? (object.startsWith("C") ? "cell" : "region"),
    number: item?.number ?? previous?.number ?? (Number(object.replace(/\D/g, "")) || 0),
    style: apiStyleOf[style.kind],
    answer: draft.answer ?? raw,
    answer_class_id: draft.answer_class_id ?? null,
    value: storedValueOf(value),
    reasons: draft.reasons ?? [],
    reason_class_id: draft.reason_class_id ?? null,
    note: draft.note ?? null,
    updated_at: new Date().toISOString(),
    reopened_at: null,
    reopened_note: null,
  };
}

function objectsOf(write: DecisionWrite): readonly string[] {
  if (write.kind === "save" || write.kind === "clear") return [write.object];
  if (write.kind === "save-batch") return write.items.map((item) => item.object);
  return write.objects;
}

function shownEntries(write: DecisionWrite): readonly [string, ReviewDecision | null][] {
  if (write.kind === "save") return [[write.object, write.shown]];
  if (write.kind === "clear") return [[write.object, null]];
  if (write.kind === "save-batch") return write.items.map((item) => [item.object, item.shown]);
  return write.objects.map((object) => [object, null]);
}

function withoutObjects(write: DecisionWrite, skip: ReadonlySet<string>): DecisionWrite | null {
  if (write.kind === "save" || write.kind === "clear") {
    return skip.has(write.object) ? null : write;
  }
  if (write.kind === "save-batch") {
    const kept = write.items.filter((item) => !skip.has(item.object));
    return kept.length === 0 ? null : { kind: "save-batch", items: kept };
  }
  const kept = write.objects.filter((object) => !skip.has(object));
  return kept.length === 0 ? null : { kind: "clear-batch", objects: kept };
}

type Entry = { readonly write: DecisionWrite; readonly done: (saved: boolean) => void };

export function createDecisionQueue(
  queryClient: QueryClient,
  key: QueryKey,
  sender: DecisionSender,
  onDrained: () => void = () => undefined,
): DecisionQueue {
  const confirmed = new Map<string, ReviewDecision | null>();
  const waiting: Entry[] = [];
  const listeners = new Set<() => void>();
  const failListeners = new Set<(object: string) => void>();
  const drainWaiters: ((ok: boolean) => void)[] = [];
  const keyHash = hashKey(key);
  let inFlight: Entry | null = null;
  let failed: DecisionWrite[] = [];
  let phase: DecisionPhase = "idle";
  let snapshot: DecisionQueueStatus = idleDecisions;

  const publish = () => {
    const count = waiting.length + (inFlight === null ? 0 : 1);
    const failedCount = failed.reduce((total, write) => total + objectsOf(write).length, 0);
    if (snapshot.phase === phase && snapshot.waiting === count && snapshot.failed === failedCount)
      return;
    snapshot = { phase, waiting: count, failed: failedCount };
    for (const listener of listeners) listener();
  };

  const listed = () => {
    const data = queryClient.getQueryData<listDecisionsResponse>(key);
    return data?.status === 200 ? data.data : undefined;
  };

  const showMany = (entries: readonly [string, ReviewDecision | null][]) => {
    if (entries.length === 0) return;
    queryClient.setQueryData<listDecisionsResponse>(key, (old) => {
      if (old?.status !== 200) return old;
      let next = old.data;
      for (const [object, shown] of entries) next = withDecision(next, object, shown);
      return { ...old, data: next };
    });
  };

  const unsent = () => (inFlight === null ? waiting : [inFlight, ...waiting]);

  const reapply = () => {
    const entries: [string, ReviewDecision | null][] = [];
    for (const { write } of unsent()) entries.push(...shownEntries(write));
    showMany(entries);
  };

  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.query.queryHash !== keyHash) return;
    if (event.action.type !== "success" || event.action.manual) return;
    reapply();
  });

  const prune = () => {
    const active = new Set<string>();
    for (const write of failed) for (const object of objectsOf(write)) active.add(object);
    for (const { write } of unsent()) for (const object of objectsOf(write)) active.add(object);
    for (const object of [...confirmed.keys()]) {
      if (!active.has(object)) confirmed.delete(object);
    }
  };

  const send = async (write: DecisionWrite): Promise<Map<string, ReviewDecision | null>> => {
    if (write.kind === "save") {
      return new Map([[write.object, await sender.save(write.object, write.draft)]]);
    }
    if (write.kind === "clear") {
      await sender.clear(write.object);
      return new Map([[write.object, null]]);
    }
    if (write.kind === "save-batch") {
      if (sender.saveBatch !== undefined) {
        const saved = await sender.saveBatch(write.items);
        return new Map(saved.map((item) => [item.object, item]));
      }
      const results = new Map<string, ReviewDecision | null>();
      for (const item of write.items) {
        results.set(item.object, await sender.save(item.object, item.draft));
      }
      return results;
    }
    if (sender.clearBatch !== undefined) {
      await sender.clearBatch(write.objects);
    } else {
      for (const object of write.objects) await sender.clear(object);
    }
    return new Map(write.objects.map((object) => [object, null]));
  };

  const settleWaiters = (ok: boolean) => {
    const pending = drainWaiters.splice(0, drainWaiters.length);
    for (const resolve of pending) resolve(ok);
  };

  const drain = async () => {
    if (inFlight !== null) return;
    while (waiting.length > 0) {
      const entry = waiting.shift();
      if (entry === undefined) break;
      inFlight = entry;
      publish();
      const { write } = entry;
      let saved: Map<string, ReviewDecision | null> | null = null;
      let ok = true;
      try {
        saved = await send(write);
      } catch {
        ok = false;
      }
      inFlight = null;
      const laterObjects = new Set<string>();
      for (const item of waiting) {
        for (const object of objectsOf(item.write)) laterObjects.add(object);
      }
      if (ok && saved !== null) {
        const toShow: [string, ReviewDecision | null][] = [];
        for (const [object, decision] of saved) {
          confirmed.set(object, decision);
          if (!laterObjects.has(object)) toShow.push([object, decision]);
        }
        showMany(toShow);
      } else {
        const kept = withoutObjects(write, laterObjects);
        if (kept !== null) {
          const keptObjects = new Set(objectsOf(kept));
          failed = [
            ...failed.flatMap((item) => {
              const trimmed = withoutObjects(item, keptObjects);
              return trimmed === null ? [] : [trimmed];
            }),
            kept,
          ];
          showMany(
            objectsOf(kept).map((object) => [object, confirmed.get(object) ?? null] as const),
          );
          for (const object of objectsOf(kept)) {
            for (const listener of failListeners) listener(object);
          }
        }
      }
      entry.done(ok);
    }
    prune();
    phase = failed.length > 0 ? "failed" : "saved";
    publish();
    settleWaiters(failed.length === 0);
    onDrained();
  };

  const push = (write: DecisionWrite) =>
    new Promise<boolean>((done) => {
      const objects = objectsOf(write);
      if (objects.length === 0) {
        done(true);
        return;
      }
      void queryClient.cancelQueries({ queryKey: key, exact: true });
      const current = listed();
      for (const object of objects) {
        if (!confirmed.has(object)) {
          confirmed.set(object, current?.find((item) => item.object === object) ?? null);
        }
      }
      const touched = new Set(objects);
      failed = failed.flatMap((item) => {
        const trimmed = withoutObjects(item, touched);
        return trimmed === null ? [] : [trimmed];
      });
      showMany(shownEntries(write));
      waiting.push({ write, done });
      phase = "saving";
      publish();
      void drain();
    });

  const retry = () => {
    const again = failed;
    if (again.length === 0) return;
    failed = [];
    for (const write of again) void push(write);
  };

  const discard = () => {
    if (failed.length === 0) return;
    failed = [];
    prune();
    phase = unsent().length > 0 ? "saving" : "saved";
    publish();
  };

  const whenDrained = () => {
    if (failed.length > 0) retry();
    if (inFlight === null && waiting.length === 0) {
      return Promise.resolve(failed.length === 0);
    }
    return new Promise<boolean>((resolve) => {
      drainWaiters.push(resolve);
    });
  };

  return {
    push,
    retry,
    discard,
    whenDrained,
    status: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onFailed: (listener) => {
      failListeners.add(listener);
      return () => {
        failListeners.delete(listener);
      };
    },
  };
}
