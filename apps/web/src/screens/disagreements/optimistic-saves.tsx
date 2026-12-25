import { Trans } from "@lingui/react/macro";
import { getGetSignOffSummaryQueryKey, getGetTaskEvaluationQueryKey } from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { hashKey, type QueryClient, type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import {
  createOptimisticQueue,
  idleSaves,
  type OptimisticQueue,
  type OptimisticStatus,
} from "./optimistic-queue.ts";

const queues = new WeakMap<QueryClient, Map<string, OptimisticQueue<never>>>();

function queueFor<T>(
  queryClient: QueryClient,
  key: QueryKey,
  dependents: readonly QueryKey[],
): OptimisticQueue<T> {
  const byKey = queues.get(queryClient) ?? new Map<string, OptimisticQueue<never>>();
  queues.set(queryClient, byKey);
  const name = hashKey(key);
  const found = byKey.get(name);
  if (found !== undefined) return found as unknown as OptimisticQueue<T>;
  const queue = createOptimisticQueue<T>(queryClient, key, dependents);
  byKey.set(name, queue as unknown as OptimisticQueue<never>);
  return queue;
}

export const signOffReadsOf = (taskId: string): readonly QueryKey[] => [
  getGetSignOffSummaryQueryKey(taskId),
  getGetTaskEvaluationQueryKey(taskId),
];

export function useOptimisticQueue<T>(
  key: QueryKey,
  dependents: readonly QueryKey[],
): {
  readonly queue: OptimisticQueue<T>;
  readonly status: OptimisticStatus;
} {
  const queryClient = useQueryClient();
  const queue = queueFor<T>(queryClient, key, dependents);
  const status = useSyncExternalStore(queue.subscribe, queue.status, () => idleSaves);
  const unsaved = status.waiting > 0;
  useEffect(() => {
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
  return { queue, status };
}

export function NotSavedBanner({
  failed,
  onRetry,
  onDismiss,
}: {
  failed: number;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  if (failed === 0) return null;
  return (
    <Banner
      tone="bad"
      role="group"
      data-testid="disagreements-not-saved"
      actions={
        <>
          <Button size="sm" onClick={onRetry}>
            <Trans>Try again</Trans>
          </Button>
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            <Trans>Dismiss</Trans>
          </Button>
        </>
      }
    >
      <b>
        {failed === 1 ? (
          <Trans>1 change was not saved and is back as it was.</Trans>
        ) : (
          <Trans>{failed} changes were not saved and are back as they were.</Trans>
        )}
      </b>
    </Banner>
  );
}
