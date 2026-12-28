import {
  type AiObjectChange,
  type AiObjectChanges,
  type AiObjectConfirm,
  type AnnotateSlideStatus,
  apiFetch,
  type ChangedAiObjects,
  type CheckDraft,
  getReviewOrder,
  type LayerObject,
  type ListedSlideStatus,
  listSharedAiObjects,
  type ReviewOrder,
  type SharedAiObject,
  type SharedAiObjects,
  type SharedLayer,
  type TaskSlide,
} from "@parfocal/api-client";
import { useQuery } from "@tanstack/react-query";
import { withEditReason } from "./edit-reason.ts";
import { everyPage } from "./every-page.ts";

export type { SharedAiObject };

const slidePath = (taskId: string, slideId: string) =>
  `/api/review-tasks/${taskId}/slides/${slideId}`;

const sharedLayerPath = (taskId: string, slideId: string) =>
  `${slidePath(taskId, slideId)}/shared-layer`;

type Answer<T> = { readonly data: T; readonly status: 200; readonly headers: Headers };

const send = <T>(url: string, method: string, body?: unknown) =>
  apiFetch<Answer<T>>(method === "GET" ? url : withEditReason(url), {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

export const readSharedLayer = (taskId: string, slideId: string) =>
  send<SharedLayer>(sharedLayerPath(taskId, slideId), "GET");

export const sharedLayerKey = (taskId: string, slideId: string) =>
  [sharedLayerPath(taskId, slideId)] as const;

export const useSharedLayer = (taskId: string, slideId: string) =>
  useQuery({
    queryKey: sharedLayerKey(taskId, slideId),
    queryFn: () => readSharedLayer(taskId, slideId),
  });

export const taskStatusKey = (taskId: string) =>
  [`/api/review-tasks/${taskId}/check-statuses`] as const;

export const taskStatusQuery = (taskId: string) => ({
  queryKey: taskStatusKey(taskId),
  queryFn: () => send<ListedSlideStatus[]>(`/api/review-tasks/${taskId}/check-statuses`, "GET"),
});

export const slideStatusOf = (
  answer: Answer<ListedSlideStatus[]> | undefined,
  slideId: string,
): AnnotateSlideStatus | undefined =>
  (answer?.status === 200 ? answer.data.find((item) => item.slide_id === slideId) : undefined)
    ?.status ?? undefined;

export const checkSlide = (taskId: string, slideId: string, draft: CheckDraft) =>
  send<AnnotateSlideStatus>(`${slidePath(taskId, slideId)}/check`, "POST", draft);

export const uncheckSlide = (taskId: string, slideId: string) =>
  send<AnnotateSlideStatus>(`${slidePath(taskId, slideId)}/uncheck`, "POST");

export const addRun = (taskId: string, slideId: string, resultSetId: string, reason?: string) =>
  send<TaskSlide>(
    `${slidePath(taskId, slideId)}/runs${reason === undefined ? "" : `?reason=${encodeURIComponent(reason)}`}`,
    "POST",
    { result_set_id: resultSetId },
  );

export const signOffSlide = (taskId: string, slideId: string) =>
  send<AnnotateSlideStatus>(`${slidePath(taskId, slideId)}/sign-off`, "POST");

export const confirmAi = (
  taskId: string,
  slideId: string,
  objectId: string,
  body: AiObjectConfirm,
) => send<LayerObject>(`${sharedLayerPath(taskId, slideId)}/ai/${objectId}/confirm`, "POST", body);

export const changeAiBatch = (
  taskId: string,
  slideId: string,
  changes: readonly AiObjectChange[],
  parts: Omit<AiObjectChanges, "changes"> = {},
) =>
  send<ChangedAiObjects>(`${sharedLayerPath(taskId, slideId)}/ai-changes`, "POST", {
    changes,
    ...parts,
  });

const AI_PAGE = 5000;

async function aiPage(taskId: string, slideId: string, offset: number) {
  const answer = await listSharedAiObjects(taskId, slideId, { offset, limit: AI_PAGE });
  if (answer.status !== 200) throw new Error(answer.data.title);
  return answer;
}

export async function readSharedAiObjects(
  taskId: string,
  slideId: string,
): Promise<Answer<SharedAiObjects>> {
  const { first, objects } = await everyPage(
    async (offset) => {
      const answer = await aiPage(taskId, slideId, offset);
      return { ...answer.data, answer };
    },
    (item) => item.object,
    (page) => `${page.total}:${page.result_set_id}`,
  );
  return { ...first.answer, data: { ...first.answer.data, objects } };
}

export const sharedAiObjectsKey = (taskId: string, slideId: string) =>
  [`${sharedLayerPath(taskId, slideId)}/ai`] as const;

export const useSharedAiObjects = (taskId: string, slideId: string, enabled: boolean) =>
  useQuery({
    queryKey: sharedAiObjectsKey(taskId, slideId),
    queryFn: () => readSharedAiObjects(taskId, slideId),
    enabled,
  });

const ORDER_PAGE = 1000;

async function orderPage(taskId: string, slideId: string, offset: number) {
  const answer = await getReviewOrder(taskId, slideId, { offset, limit: ORDER_PAGE });
  if (answer.status !== 200) throw new Error(answer.data.title);
  return answer;
}

export async function readReviewOrder(
  taskId: string,
  slideId: string,
): Promise<Answer<ReviewOrder>> {
  const { first, objects } = await everyPage(
    async (offset) => {
      const answer = await orderPage(taskId, slideId, offset);
      return { ...answer.data, answer };
    },
    (item) => item.object,
  );
  return { ...first.answer, data: { ...first.answer.data, objects } };
}

export const useFullReviewOrder = (taskId: string, slideId: string, enabled: boolean) =>
  useQuery({
    queryKey: [`${slidePath(taskId, slideId)}/order`, "all"] as const,
    queryFn: () => readReviewOrder(taskId, slideId),
    enabled,
  });
