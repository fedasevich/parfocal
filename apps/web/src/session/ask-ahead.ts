import {
  getGetDisagreementQueueQueryOptions,
  getGetEvaluationReportQueryOptions,
  getGetMeQueryOptions,
  getGetMyChecklistQueryOptions,
  getGetMyHomeQueryOptions,
  getGetMySettingLayersQueryOptions,
  getGetProjectOverviewQueryOptions,
  getGetProjectQueryOptions,
  getGetReviewTaskQueryOptions,
  getGetTaskEvaluationQueryOptions,
  getGetTaskReportLayoutQueryOptions,
  getListEvaluationChangesQueryOptions,
  getListEvaluationVersionsQueryOptions,
  getListMyReviewTasksQueryOptions,
  getListProjectSlidesQueryOptions,
  getListProjectsQueryOptions,
  getListReviewObjectsQueryOptions,
  listMyReviewTasks,
} from "@parfocal/api-client";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { everySlideOptions } from "../every-slide-options.ts";
import { locksAt } from "./lock-rules.ts";
import { type SeenBefore, seenBefore } from "./seen-before.ts";

type Ask = (client: QueryClient) => Promise<unknown>;
type Askable = { readonly queryKey: QueryKey; readonly queryFn?: unknown };
type MyTasks = ReturnType<typeof listMyReviewTasks>;
type Place = { readonly pathname: string; readonly search: string };

export const askedAhead = { askedAhead: true } as const;
export const aheadLifetimeMs = 30_000;
export const justAskedMs = 2_000;

const id = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
const projectPath = new RegExp(`^/projects/${id}/?$`);
const slidePath = new RegExp(`^/projects/${id}/slides/${id}/?$`);
const taskPath = new RegExp(`^/tasks/${id}(?:/guided)?/?$`);
const evaluationPath = new RegExp(`^/tasks/${id}/evaluation/?$`);
const wholeId = new RegExp(`^${id}$`);

const asking =
  (options: Askable): Ask =>
  (client) =>
    client.query({ ...options, meta: askedAhead } as Parameters<QueryClient["query"]>[0]);

const askingEverySlide =
  (project: string): Ask =>
  (client) =>
    client.infiniteQuery({ ...everySlideOptions({ project_id: project }), meta: askedAhead });

let myTasks: { readonly at: number; readonly answer: MyTasks } | null = null;

export function joinedMyTasks(client: QueryClient): MyTasks {
  return client.query({
    ...getListMyReviewTasksQueryOptions(),
    staleTime: 0,
    retry: false,
    meta: askedAhead,
  });
}

function askMyTasks(): Ask {
  return (client) => {
    const answer = joinedMyTasks(client);
    myTasks = { at: Date.now(), answer };
    return answer;
  };
}

export function myTasksAskedAhead(
  ask: () => MyTasks = listMyReviewTasks,
  now = Date.now(),
): MyTasks {
  const taken = myTasks;
  myTasks = null;
  if (taken === null || now - taken.at > aheadLifetimeMs) return ask();
  return taken.answer.catch(ask);
}

export function questionsOf({ pathname, search }: Place, pages: readonly string[]): Ask[] {
  const opened = (whole: string) => pages.some((page) => page.includes(whole));
  if (pathname === "/") {
    return [
      asking(getGetMyHomeQueryOptions()),
      asking(getListProjectsQueryOptions()),
      asking(getGetMySettingLayersQueryOptions()),
      asking(getGetMyChecklistQueryOptions()),
    ];
  }
  const project = projectPath.exec(pathname)?.[1];
  if (project !== undefined) {
    return [
      asking(getGetProjectQueryOptions(project)),
      ...(opened(project) ? [asking(getGetProjectOverviewQueryOptions(project))] : []),
      askingEverySlide(project),
      asking(getListProjectSlidesQueryOptions(project)),
    ];
  }
  const reviewed = taskPath.exec(pathname)?.[1];
  if (reviewed !== undefined) return [asking(getGetReviewTaskQueryOptions(reviewed)), askMyTasks()];
  const evaluated = evaluationPath.exec(pathname)?.[1];
  if (evaluated !== undefined && opened(evaluated)) {
    return [
      asking(getGetEvaluationReportQueryOptions(evaluated)),
      asking(getGetTaskReportLayoutQueryOptions(evaluated)),
      asking(getGetTaskEvaluationQueryOptions(evaluated)),
      asking(getGetDisagreementQueueQueryOptions(evaluated)),
      asking(getListEvaluationVersionsQueryOptions(evaluated)),
      asking(getListEvaluationChangesQueryOptions(evaluated)),
      asking(getGetReviewTaskQueryOptions(evaluated)),
    ];
  }
  const slide = slidePath.exec(pathname)?.[2];
  const task = new URLSearchParams(search).get("task");
  if (slide === undefined || task === null || !wholeId.test(task)) return [];
  return [
    asking(getGetReviewTaskQueryOptions(task)),
    asking(getListReviewObjectsQueryOptions(task, slide)),
  ];
}

export function askAhead(client: QueryClient, place: Place, seen: SeenBefore = seenBefore()): void {
  if (!locksAt(place.pathname)) return;
  client.query(getGetMeQueryOptions()).catch(() => {});
  const [person, ...pages] = seen;
  if (!person) return;
  for (const ask of questionsOf(place, pages)) ask(client).catch(() => {});
}
