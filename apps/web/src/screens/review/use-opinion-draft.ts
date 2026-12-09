import { msg } from "@lingui/core/macro";
import {
  ApiError,
  getGetOpinionQueryKey,
  type getOpinionResponse,
  getSaveOpinionMutationKey,
  saveOpinion,
} from "@parfocal/api-client";
import { MutationObserver, type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { i18n } from "../../i18n/i18n.ts";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import { markTried } from "../home/getting-started.ts";
import type { ReviewSession } from "./review-data.ts";

const asText = (value: unknown) => {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return String(value);
};

const asAnswer = (kind: string | undefined, value: string) => {
  if (value === "") return null;
  if (kind === "scale") return Number(value);
  if (kind === "yesno") return value === "Yes";
  return value;
};

type OpinionQueue = {
  readonly save: (key: string, value: unknown) => void;
  readonly flush: () => Promise<boolean>;
  readonly saving: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
};

const queues = new WeakMap<QueryClient, Map<string, OpinionQueue>>();

function createOpinionQueue(
  queryClient: QueryClient,
  taskId: string,
  slideId: string,
): OpinionQueue {
  const queryKey = getGetOpinionQueryKey(taskId, slideId);
  const listeners = new Set<() => void>();
  const pendingAnswers = new Map<string, unknown>();
  const failedAnswers = new Map<string, unknown>();
  const waiters: ((ok: boolean) => void)[] = [];
  let inFlight = false;
  let version: string | undefined;

  const currentVersion = () => {
    const cached = queryClient.getQueryData<getOpinionResponse>(queryKey);
    return version ?? (cached?.status === 200 ? cached.data.version : undefined);
  };

  const dropStaleEdits = () => {
    pendingAnswers.clear();
    failedAnswers.clear();
    version = undefined;
    showUndoToast({
      message: i18n._(
        msg`Your opinion was changed somewhere else. The latest answers are loaded, so please check them.`,
      ),
    });
    void queryClient.invalidateQueries({ queryKey });
  };

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const updateCache = (answers: Record<string, unknown>) => {
    queryClient.setQueryData<getOpinionResponse>(queryKey, (old) => {
      if (old?.status !== 200) return old;
      const merged: Record<string, unknown> = { ...old.data.answers };
      for (const [key, value] of Object.entries(answers)) {
        if (value === null) delete merged[key];
        else merged[key] = value;
      }
      return { ...old, data: { ...old.data, answers: merged } };
    });
  };

  const settleWaiters = (ok: boolean) => {
    const list = waiters.splice(0, waiters.length);
    for (const resolve of list) resolve(ok);
  };

  const drain = async () => {
    if (inFlight) return;
    inFlight = true;
    notify();
    while (pendingAnswers.size > 0) {
      const batch = Object.fromEntries(pendingAnswers);
      pendingAnswers.clear();
      try {
        const response = await new MutationObserver(queryClient, {
          mutationKey: getSaveOpinionMutationKey(),
          mutationFn: () =>
            saveOpinion(taskId, slideId, { answers: batch, version: currentVersion() ?? null }),
          onError: () => undefined,
        }).mutate();
        if (response.status !== 200) throw new Error("The opinion was not saved");
        version = response.data.version;
        for (const key of Object.keys(batch)) failedAnswers.delete(key);
        markTried("opinion");
        if (pendingAnswers.size === 0) {
          queryClient.setQueryData<getOpinionResponse>(queryKey, (old) =>
            old?.status === 200 ? { ...old, data: response.data } : old,
          );
        }
      } catch (error) {
        if (error instanceof ApiError && error.problem?.code === "opinion-changed") {
          dropStaleEdits();
          break;
        }
        for (const [key, value] of Object.entries(batch)) {
          if (!pendingAnswers.has(key)) failedAnswers.set(key, value);
        }
      }
    }
    inFlight = false;
    notify();
    settleWaiters(failedAnswers.size === 0);
    if (failedAnswers.size === 0) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  const save = (key: string, value: unknown) => {
    failedAnswers.delete(key);
    pendingAnswers.set(key, value);
    updateCache({ [key]: value });
    void drain();
  };

  const flush = () => {
    if (failedAnswers.size > 0) {
      for (const [key, value] of failedAnswers) {
        if (!pendingAnswers.has(key)) pendingAnswers.set(key, value);
      }
      failedAnswers.clear();
      void drain();
    }
    if (!inFlight && pendingAnswers.size === 0) {
      return Promise.resolve(failedAnswers.size === 0);
    }
    return new Promise<boolean>((resolve) => {
      waiters.push(resolve);
    });
  };

  return {
    save,
    flush,
    saving: () => inFlight || pendingAnswers.size > 0,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function opinionQueueFor(
  queryClient: QueryClient,
  taskId: string,
  slideId: string,
): OpinionQueue {
  const byKey = queues.get(queryClient) ?? new Map<string, OpinionQueue>();
  queues.set(queryClient, byKey);
  const name = `${taskId}/${slideId}`;
  const found = byKey.get(name);
  if (found !== undefined) return found;
  const created = createOpinionQueue(queryClient, taskId, slideId);
  byKey.set(name, created);
  return created;
}

export function useOpinionDraft(session: ReviewSession, hidden: string[] = []) {
  const queryClient = useQueryClient();
  const { taskId, slideId } = session;
  const scope = `${taskId}/${slideId}`;
  const [state, setState] = useState<{ scope: string; edits: Record<string, string> }>({
    scope,
    edits: {},
  });
  const edits = state.scope === scope ? state.edits : {};
  const queue = opinionQueueFor(queryClient, taskId, slideId);
  const saving = useSyncExternalStore(queue.subscribe, queue.saving);
  const saved = Object.fromEntries(
    Object.entries(session.opinion?.answers ?? {})
      .filter(([key]) => !hidden.includes(key))
      .map(([key, value]) => [key, asText(value)]),
  );
  const answers: Record<string, string> = { ...saved, ...edits };
  const change = (key: string, value: string) => {
    setState((before) => ({
      scope,
      edits: { ...(before.scope === scope ? before.edits : {}), [key]: value },
    }));
    const kind = session.opinion?.questions.find((item) => item.key === key)?.kind;
    queue.save(key, asAnswer(kind, value));
  };
  return { answers, change, saving, flush: queue.flush };
}
