import type {
  listDecisionsResponse,
  ReviewDecision,
  ReviewDecisionDraft,
  ReviewObject,
} from "@parfocal/api-client";
import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { apiStyleOf, type Count, type ReviewStyle } from "./decision-mapping.ts";

export type DecisionWrite =
  | {
      readonly kind: "save";
      readonly object: string;
      readonly draft: ReviewDecisionDraft;
      readonly shown: ReviewDecision;
    }
  | { readonly kind: "clear"; readonly object: string };

export type DecisionSender = {
  readonly save: (object: string, draft: ReviewDecisionDraft) => Promise<ReviewDecision>;
  readonly clear: (object: string) => Promise<void>;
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
    value,
    reasons: draft.reasons ?? [],
    reason_class_id: draft.reason_class_id ?? null,
    note: draft.note ?? null,
    updated_at: new Date().toISOString(),
    reopened_at: null,
    reopened_note: null,
  };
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
  const keyHash = hashKey(key);
  let inFlight: Entry | null = null;
  let failed: DecisionWrite[] = [];
  let phase: DecisionPhase = "idle";
  let snapshot: DecisionQueueStatus = idleDecisions;

  const publish = () => {
    const count = waiting.length + (inFlight === null ? 0 : 1);
    if (
      snapshot.phase === phase &&
      snapshot.waiting === count &&
      snapshot.failed === failed.length
    )
      return;
    snapshot = { phase, waiting: count, failed: failed.length };
    for (const listener of listeners) listener();
  };

  const listed = () => {
    const data = queryClient.getQueryData<listDecisionsResponse>(key);
    return data?.status === 200 ? data.data : undefined;
  };

  const show = (object: string, shown: ReviewDecision | null) =>
    queryClient.setQueryData<listDecisionsResponse>(key, (old) =>
      old?.status === 200 ? { ...old, data: withDecision(old.data, object, shown) } : old,
    );

  const shownBy = (write: DecisionWrite) => (write.kind === "save" ? write.shown : null);

  const unsent = () => (inFlight === null ? waiting : [inFlight, ...waiting]);

  const reapply = () => {
    for (const { write } of unsent()) show(write.object, shownBy(write));
  };

  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.query.queryHash !== keyHash) return;
    if (event.action.type !== "success" || event.action.manual) return;
    reapply();
  });

  const prune = () => {
    for (const object of [...confirmed.keys()]) {
      const open =
        failed.some((write) => write.object === object) ||
        unsent().some(({ write }) => write.object === object);
      if (!open) confirmed.delete(object);
    }
  };

  const send = (write: DecisionWrite): Promise<ReviewDecision | null> =>
    write.kind === "save"
      ? sender.save(write.object, write.draft)
      : sender.clear(write.object).then(() => null);

  const drain = async () => {
    if (inFlight !== null) return;
    while (waiting.length > 0) {
      const entry = waiting.shift();
      if (entry === undefined) break;
      inFlight = entry;
      publish();
      const { write } = entry;
      let saved: ReviewDecision | null = null;
      let ok = true;
      try {
        saved = await send(write);
      } catch {
        ok = false;
      }
      inFlight = null;
      const later = waiting.some((item) => item.write.object === write.object);
      if (ok) {
        confirmed.set(write.object, saved);
        if (!later) show(write.object, saved);
      } else if (!later) {
        failed = [...failed.filter((item) => item.object !== write.object), write];
        show(write.object, confirmed.get(write.object) ?? null);
        for (const listener of failListeners) listener(write.object);
      }
      entry.done(ok);
    }
    prune();
    phase = failed.length > 0 ? "failed" : "saved";
    publish();
    onDrained();
  };

  const push = (write: DecisionWrite) =>
    new Promise<boolean>((done) => {
      void queryClient.cancelQueries({ queryKey: key, exact: true });
      if (!confirmed.has(write.object)) {
        confirmed.set(
          write.object,
          listed()?.find((item) => item.object === write.object) ?? null,
        );
      }
      failed = failed.filter((item) => item.object !== write.object);
      show(write.object, shownBy(write));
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
    onFailed: (listener) => {
      failListeners.add(listener);
      return () => {
        failListeners.delete(listener);
      };
    },
  };
}
