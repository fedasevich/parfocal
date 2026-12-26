import {
  clearDecision,
  clearDecisionBatch,
  getClearDecisionBatchMutationKey,
  getClearDecisionMutationKey,
  getListDecisionsQueryKey,
  getSaveDecisionBatchMutationKey,
  getSaveDecisionMutationKey,
  saveDecision,
  saveDecisionBatch,
} from "@parfocal/api-client";
import { MutationObserver, type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import {
  createDecisionQueue,
  type DecisionQueue,
  type DecisionQueueStatus,
  idleDecisions,
} from "./decision-queue.ts";

const queues = new WeakMap<QueryClient, Map<string, DecisionQueue>>();

export const runMutation = <T>(
  queryClient: QueryClient,
  mutationKey: readonly unknown[],
  send: () => Promise<T>,
) =>
  new MutationObserver<T, unknown, void>(queryClient, {
    mutationKey,
    mutationFn: send,
    onError: () => undefined,
  }).mutate();

export function decisionQueueFor(
  queryClient: QueryClient,
  taskId: string,
  slideId: string,
): DecisionQueue {
  const byKey = queues.get(queryClient) ?? new Map<string, DecisionQueue>();
  queues.set(queryClient, byKey);
  const name = `${taskId}/${slideId}`;
  const found = byKey.get(name);
  if (found !== undefined) return found;
  const key = getListDecisionsQueryKey(taskId, slideId);
  const queue = createDecisionQueue(
    queryClient,
    key,
    {
      save: (object, draft) =>
        runMutation(queryClient, getSaveDecisionMutationKey(), () =>
          saveDecision(taskId, slideId, object, draft),
        ).then((response) => {
          if (response.status !== 200) throw new Error("The decision was not saved");
          return response.data;
        }),
      clear: (object) =>
        runMutation(queryClient, getClearDecisionMutationKey(), () =>
          clearDecision(taskId, slideId, object),
        ).then(() => undefined),
      saveBatch: (items) =>
        runMutation(queryClient, getSaveDecisionBatchMutationKey(), () =>
          saveDecisionBatch(taskId, slideId, {
            decisions: items.map(({ object, draft }) => ({ object, ...draft })),
          }),
        ).then((response) => {
          if (response.status !== 200) throw new Error("The decisions were not saved");
          return response.data;
        }),
      clearBatch: (objects) =>
        runMutation(queryClient, getClearDecisionBatchMutationKey(), () =>
          clearDecisionBatch(taskId, slideId, { objects: [...objects] }),
        ).then(() => undefined),
    },
    () => void queryClient.invalidateQueries({ queryKey: key }),
  );
  byKey.set(name, queue);
  return queue;
}

export function useDecisionQueue(taskId: string, slideId: string): DecisionQueue {
  return decisionQueueFor(useQueryClient(), taskId, slideId);
}

const quiet = () => () => undefined;
const idle = () => idleDecisions;
const noop = () => undefined;

export function useDecisionSaveStatus(
  taskId: string | null | undefined,
  slideId: string,
): DecisionQueueStatus & { readonly retry: () => void; readonly discard: () => void } {
  const queryClient = useQueryClient();
  const queue = taskId ? decisionQueueFor(queryClient, taskId, slideId) : null;
  const status = useSyncExternalStore(queue?.subscribe ?? quiet, queue?.status ?? idle);
  const unsaved = status.waiting > 0;
  useEffect(() => {
    if (queue === null) return;
    const resume = () => queue.retry();
    window.addEventListener("online", resume);
    return () => window.removeEventListener("online", resume);
  }, [queue]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  return {
    ...status,
    retry: queue?.retry ?? noop,
    discard: queue?.discard ?? noop,
  };
}
