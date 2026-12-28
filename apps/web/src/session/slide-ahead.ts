import {
  getGetMeQueryOptions,
  getGetMyDisplayQueryOptions,
  getGetOpinionQueryOptions,
  getGetProjectQueryOptions,
  getGetReviewedLayerQueryOptions,
  getGetReviewTaskQueryKey,
  getGetReviewTaskQueryOptions,
  getGetReviewTaskStatesQueryOptions,
  getGetSlideNeighboursQueryOptions,
  getListDecisionsQueryOptions,
  getListMyReviewTasksQueryKey,
  getListProjectClassesQueryOptions,
  getListProjectSlidesQueryOptions,
  getListProjectsQueryOptions,
  getListReviewObjectsQueryOptions,
  getListSlideResultSetsQueryOptions,
  getListThreadsOnSlideQueryOptions,
  getListThreadsQueryOptions,
  type getReviewTaskResponse,
  listAnnotations,
  type listMyReviewTasksResponse,
  type ReviewTaskDetail,
} from "@parfocal/api-client";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { taskStatusQuery } from "../annotations/annotate-task-api.ts";
import { earlyKeys, readEarly } from "../annotations/early-reads.ts";
import { readLayerGroups } from "../annotations/saved-groups.ts";
import { everySlideOptions } from "../every-slide-options.ts";
import { reviewsTask } from "../screens/review/display-model.ts";
import { resultMissingOf } from "../viewer/stage-issues.ts";
import { slideOutsideTask } from "../viewer/task-membership.ts";
import { assignedTo } from "../viewer/viewer-access.ts";

type Kind = "review" | "annotate" | "count";
type Askable = { readonly queryKey: QueryKey; readonly queryFn?: unknown };

export type SlidePlace = {
  readonly slideId: string;
  readonly projectId?: string | undefined;
  readonly taskId?: string | undefined;
  readonly mode?: string | undefined;
};

const askedAhead = { askedAhead: true } as const;
const reviewModes = new Set(["guided", "review", "cells"]);

function ask(client: QueryClient, options: Askable): void {
  client
    .query({ ...options, meta: askedAhead } as Parameters<QueryClient["query"]>[0])
    .catch(() => {});
}

const kindOfMode = (mode: string | undefined): Kind | undefined => {
  if (mode === "annotate" || mode === "count") return mode;
  return mode !== undefined && reviewModes.has(mode) ? "review" : undefined;
};

function fromAddress(
  client: QueryClient,
  { slideId, projectId, taskId }: SlidePlace,
  kind: Kind | undefined,
): void {
  if (taskId !== undefined) {
    ask(client, getGetReviewTaskQueryOptions(taskId));
    if (kind === undefined || kind === "review") {
      ask(client, getListReviewObjectsQueryOptions(taskId, slideId));
    }
    ask(client, getListThreadsQueryOptions(taskId, slideId));
    if (kind === "review") {
      ask(client, getListDecisionsQueryOptions(taskId, slideId));
      ask(client, getGetOpinionQueryOptions(taskId, slideId));
      ask(client, getGetSlideNeighboursQueryOptions(slideId, { from: "task", task_id: taskId }));
    }
  }
  if (projectId === undefined) return;
  ask(client, getGetProjectQueryOptions(projectId));
  ask(client, getListProjectSlidesQueryOptions(projectId));
  if (kind === "review") ask(client, getListProjectsQueryOptions());
  client
    .infiniteQuery({ ...everySlideOptions({ project_id: projectId }), meta: askedAhead })
    .catch(() => {});
  if (taskId === undefined) {
    ask(
      client,
      getGetSlideNeighboursQueryOptions(slideId, { from: "all-slides", project_id: projectId }),
    );
  }
  if (taskId === undefined || kind === "review" || kind === "count") {
    ask(client, getListProjectClassesQueryOptions(projectId));
  }
}

async function ownReviewOf(
  client: QueryClient,
  task: ReviewTaskDetail,
  slideId: string,
  openedAt: number,
): Promise<void> {
  const answer = await client.query(getGetMeQueryOptions());
  if (answer.status !== 200) return;
  const me = answer.data.user_id;
  if (reviewsTask(task, me)) ask(client, getGetMyDisplayQueryOptions(task.id));
  if (resultMissingOf(task.slides, slideId) || !assignedTo(task.slides, slideId, me)) return;
  readEarly(
    earlyKeys.reviewed(task.id, slideId),
    () =>
      client.query({
        ...getGetReviewedLayerQueryOptions(task.id, slideId),
        staleTime: 0,
        meta: askedAhead,
      }),
    openedAt,
  );
}

function fromStage(
  client: QueryClient,
  { slideId, projectId }: SlidePlace,
  task: ReviewTaskDetail | undefined,
  openedAt: number,
): void {
  if (task?.kind === "review" && task.ai_hidden_first_read) return;
  if (projectId !== undefined) ask(client, getListThreadsOnSlideQueryOptions(projectId, slideId));
  ask(client, getListSlideResultSetsQueryOptions(slideId));
  if (task?.kind === "annotate") {
    ask(client, taskStatusQuery(task.id));
    readEarly(
      earlyKeys.groups(slideId, task.id),
      () => readLayerGroups(slideId, task.id),
      openedAt,
    );
    return;
  }
  readEarly(earlyKeys.annotations(slideId), () => listAnnotations(slideId), openedAt);
  readEarly(earlyKeys.groups(slideId, null), () => readLayerGroups(slideId, null), openedAt);
  if (task?.kind !== "review") return;
  ask(client, getGetReviewTaskStatesQueryOptions(task.id));
  ownReviewOf(client, task, slideId, openedAt).catch(() => {});
}

export function askSlideAhead(client: QueryClient, place: SlidePlace, openedAt = Date.now()): void {
  const { slideId, taskId } = place;
  if (taskId === undefined) {
    fromAddress(client, place, undefined);
    fromStage(client, place, undefined, openedAt);
    return;
  }
  const cached = client.getQueryData<getReviewTaskResponse>(getGetReviewTaskQueryKey(taskId));
  const listed = client.getQueryData<listMyReviewTasksResponse>(getListMyReviewTasksQueryKey());
  const detail = cached?.status === 200 ? cached.data : undefined;
  const mine =
    listed?.status === 200 ? listed.data.find((candidate) => candidate.id === taskId) : undefined;
  fromAddress(
    client,
    { ...place, projectId: place.projectId ?? detail?.project_id ?? mine?.project.id },
    detail?.kind ?? mine?.kind ?? kindOfMode(place.mode),
  );
  client
    .query({ ...getGetReviewTaskQueryOptions(taskId), meta: askedAhead })
    .then((answer) => {
      if (answer.status !== 200 || slideOutsideTask(answer.data, slideId)) return;
      const task = answer.data;
      const known = { ...place, projectId: place.projectId ?? task.project_id };
      fromAddress(client, known, task.kind);
      fromStage(client, known, task, openedAt);
    })
    .catch(() => {});
}
