import {
  getDisagreementQueue,
  getReviewTask,
  getTaskEvaluation,
  listMyAdjudications,
  listMyReviewTasks,
  listProjectSlides,
  listProjects,
  listReviewTasks,
  listTasksAssignedByMe,
  type Me,
} from "@parfocal/api-client";
import { canCreateProjects } from "../shell/project-creation.ts";
import { mayManageTasks, workspaceRoleOf } from "../viewer/viewer-access.ts";
import type { ShortTourFacts, SlideOnTask } from "./short-tour-plan.ts";

type Answer = { status: number; data: unknown };
type Data<R> = Extract<R, { status: 200 }> extends { data: infer D } ? D : never;

const checkedTasks = 4;

async function answer<R extends Answer>(call: Promise<R>): Promise<Data<R> | undefined> {
  try {
    const response = await call;
    return response.status === 200 ? (response.data as Data<R>) : undefined;
  } catch {
    return undefined;
  }
}

async function firstThat(
  ids: readonly string[],
  opens: (id: string) => Promise<unknown>,
): Promise<string | undefined> {
  for (const id of ids.slice(0, checkedTasks)) {
    if ((await opens(id)) !== undefined) return id;
  }
  return undefined;
}

async function openWork(): Promise<{ review?: SlideOnTask; annotate?: SlideOnTask }> {
  const mine = (await answer(listMyReviewTasks())) ?? [];
  const open = mine.filter(
    (task) =>
      task.next_slide_id !== null && (task.status === "not-started" || task.status === "in-review"),
  );
  const found: { review?: SlideOnTask; annotate?: SlideOnTask } = {};
  const details = await Promise.all(open.map((task) => answer(getReviewTask(task.id))));
  for (const [index, task] of open.entries()) {
    const kind = details[index]?.kind;
    if (kind === undefined || kind === "count" || task.next_slide_id === null) continue;
    found[kind] ??= {
      projectId: task.project.id,
      slideId: task.next_slide_id,
      taskId: task.id,
    };
  }
  return found;
}

async function handedOut(projectId: string | undefined) {
  const assigned = (await answer(listTasksAssignedByMe())) ?? [];
  const projectIds = [
    ...new Set([...(projectId ? [projectId] : []), ...assigned.map((task) => task.project.id)]),
  ];
  const listed = await Promise.all(projectIds.map((id) => answer(listReviewTasks(id))));
  const reviews = new Set(
    listed.flatMap((tasks) =>
      (tasks ?? [])
        .filter((task) => task.kind === "review" && !task.withdrawn_at)
        .map((task) => task.id),
    ),
  );
  const own = assigned.filter((task) => reviews.has(task.id));
  const withStatus = (...statuses: string[]) =>
    own.filter((task) => statuses.includes(task.status)).map((task) => task.id);
  const [queueTaskId, reportTaskId] = await Promise.all([
    firstThat(withStatus("disagreements", "ready-to-sign-off"), (id) =>
      answer(getDisagreementQueue(id)),
    ),
    firstThat(withStatus("signed-off"), (id) => answer(getTaskEvaluation(id))),
  ]);
  return { queueTaskId, reportTaskId };
}

export async function shortTourFacts(me: Me): Promise<ShortTourFacts> {
  const projects = (await answer(listProjects())) ?? [];
  const role = workspaceRoleOf(me);
  const projectId = projects[0]?.id;
  const managedProjectId = projects.find((project) =>
    mayManageTasks(role, project.my_role ?? undefined),
  )?.id;
  const [work, tasks, adjudications, slides] = await Promise.all([
    openWork(),
    handedOut(managedProjectId),
    answer(listMyAdjudications()),
    projectId === undefined ? undefined : answer(listProjectSlides(projectId)),
  ]);
  const slideId = slides?.[0]?.id;
  return {
    createsProjects: canCreateProjects(me),
    projectId,
    managedProjectId,
    ...tasks,
    ...work,
    adjudicationTaskId: adjudications?.find((item) => item.decided < item.objects.length)?.task_id,
    slide: projectId !== undefined && slideId !== undefined ? { projectId, slideId } : undefined,
  };
}
