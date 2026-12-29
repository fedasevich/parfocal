import { msg } from "@lingui/core/macro";
import {
  getGetOpinionQueryKey,
  getSaveOpinionMutationKey,
  saveOpinion,
} from "@parfocal/api-client";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { i18n } from "../../i18n/i18n.ts";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import { markTried } from "../home/getting-started.ts";
import { createOpinionQueue, type OpinionQueue } from "./opinion-queue.ts";
import type { ReviewSession } from "./review-data.ts";
import { runMutation } from "./use-decision-queue.ts";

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

const queues = new WeakMap<QueryClient, Map<string, OpinionQueue>>();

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
  const created = createOpinionQueue({
    queryClient,
    queryKey: getGetOpinionQueryKey(taskId, slideId),
    send: async (answers, version) => {
      const response = await runMutation(queryClient, getSaveOpinionMutationKey(), () =>
        saveOpinion(taskId, slideId, { answers, version }),
      );
      if (response.status !== 200) throw new Error("The opinion was not saved");
      return response.data;
    },
    onSaved: () => markTried("opinion"),
    onReloaded: () =>
      showUndoToast({
        message: i18n._(
          msg`Your opinion was changed somewhere else. The latest answers are loaded, so please check them.`,
        ),
      }),
  });
  byKey.set(name, created);
  return created;
}

export function useOpinionDraft(session: ReviewSession, hidden: string[] = []) {
  const queryClient = useQueryClient();
  const queue = opinionQueueFor(queryClient, session.taskId, session.slideId);
  const { saving, failed, reloads, edits } = useSyncExternalStore(queue.subscribe, queue.status);
  const saved = Object.fromEntries(
    Object.entries(session.opinion?.answers ?? {})
      .filter(([key]) => !hidden.includes(key))
      .map(([key, value]) => [key, asText(value)]),
  );
  const answers: Record<string, string> = { ...saved, ...edits };
  const change = (key: string, value: string) => {
    const kind = session.opinion?.questions.find((item) => item.key === key)?.kind;
    queue.save(key, asAnswer(kind, value), value);
  };
  return { answers, change, saving, failed, reloads, retry: queue.retry, flush: queue.flush };
}
