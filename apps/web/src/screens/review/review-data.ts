import {
  type MyDisplay,
  type Neighbours,
  type Opinion,
  type ReviewDecision,
  type ReviewObject,
  type ReviewTaskDetail,
  type Thread,
  useGetMe,
  useGetOpinion,
  useGetReviewTask,
  useGetSlideNeighbours,
  useListDecisions,
  useListProjectClasses,
  useListProjects,
  useListReviewObjects,
  useListThreads,
} from "@parfocal/api-client";
import type { ProjectClass } from "@parfocal/ui/components/decision-buttons";
import { useMemo, useState } from "react";
import { useEverySlide } from "../../every-slide.ts";
import { formatDue } from "../format.ts";
import type { Loaded } from "../load-failed.tsx";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { withoutClaim } from "./decision-mapping.ts";
import { type ReviewStyle, toReviewStyle } from "./decision-style.ts";
import { type TaskDisplayView, taskDisplayView } from "./display-model.ts";
import { fromMentionTokensOrNull } from "./mention-picking.ts";
import {
  nextReviewOrderState,
  preparingInterval,
  type ReviewOrderState,
} from "./review-order-state.ts";
import { useMyDisplay } from "./use-my-display.ts";

export type SlideThread = {
  id: string;
  slide_id: string;
  task_id: string | null;
  anchor: string;
  replies: number;
  resolved: boolean;
};

export const toSlideThreads = (threads: Thread[]): SlideThread[] =>
  threads.flatMap((thread) =>
    thread.anchor.object_id
      ? [
          {
            id: thread.id,
            slide_id: thread.slide_id,
            task_id: thread.task_id,
            anchor: thread.anchor.object_id,
            replies: Math.max(0, thread.message_count - 1),
            resolved: thread.resolved_at !== null,
          },
        ]
      : [],
  );

export const onSlideOrMerged = (objects: readonly ReviewObject[] = []) => ({
  objects: objects.filter((item) => !item.merged_into),
  mergedAway: objects.filter((item) => item.merged_into),
});

const asAnswered = (decision: ReviewDecision): ReviewDecision =>
  decision.value === "unsure"
    ? decision
    : { ...decision, value: null, ai_class_id: null, ai_score: null };

export type ReviewSession = {
  taskId: string;
  slideId: string;
  task: ReviewTaskDetail | undefined;
  taskName: string;
  taskSub: string;
  slideName: string;
  folderName: string | null;
  objects: ReviewObject[];
  mergedAway: ReviewObject[];
  added: { object: string; note: string | null }[];
  decisions: Map<string, ReviewDecision>;
  style: ReviewStyle;
  classes: ProjectClass[];
  display: TaskDisplayView | undefined;
  myDisplay: MyDisplay | undefined;
  opinion: Opinion | undefined;
  neighbours: Neighbours | undefined;
  threads: SlideThread[];
  meId: string | undefined;
  nodeStaging: boolean;
  slideSize: { width: number; height: number } | null;
  ready: boolean;
  decisionsReady?: boolean;
  order: ReviewOrderState;
  readyInSeconds: number | null;
  retryOrder: () => void;
  needed: Loaded[];
};

export function useReviewSession(
  taskId: string,
  slideId: string,
  viewedProjectId?: string,
): ReviewSession {
  const taskQuery = useGetReviewTask(taskId);
  const task = okData(taskQuery.data);
  const projectId = task?.project_id ?? "";
  const slideOutsideTask =
    task !== undefined && viewedProjectId !== undefined && task.project_id !== viewedProjectId;
  const objectsQuery = useListReviewObjects(taskId, slideId, {
    query: {
      enabled: viewedProjectId === undefined || (task !== undefined && !slideOutsideTask),
      refetchInterval: (query) => preparingInterval(okData(query.state.data), query.state.error),
    },
  });
  const answered = slideOutsideTask ? undefined : okData(objectsQuery.data);
  const [heldOrder, holdOrder] = useState<ReviewOrderState>("ready");
  const order = nextReviewOrderState(
    heldOrder,
    answered,
    objectsQuery.error,
    objectsQuery.isFetching,
  );
  const reviewObjects = order === "preparing" ? undefined : answered;
  if (order !== heldOrder) holdOrder(order);
  const listedObjects = reviewObjects?.objects;
  const taskStyle = toReviewStyle(task?.decision);
  const claimHidden = reviewObjects?.claim_hidden ?? taskStyle.claimHidden;
  const { objects, mergedAway } = useMemo(
    () => onSlideOrMerged(claimHidden ? listedObjects?.map(withoutClaim) : listedObjects),
    [listedObjects, claimHidden],
  );
  const decisionsQuery = useListDecisions(taskId, slideId);
  const decisions = okData(decisionsQuery.data) ?? [];
  const person = usePeople();
  const nameOf = (userId: string) => person(userId)?.name;
  const myDisplay = useMyDisplay(taskId);
  const opinion = okData(useGetOpinion(taskId, slideId).data);
  const neighbours = okData(useGetSlideNeighbours(slideId, { from: "task", task_id: taskId }).data);
  const classesQuery = useListProjectClasses(projectId, { query: { enabled: projectId !== "" } });
  const classes = okData(classesQuery.data);
  const threads = toSlideThreads(okData(useListThreads(taskId, slideId).data) ?? []);
  const me = okData(useGetMe().data);
  const projectName =
    okData(useListProjects().data)?.find((project) => project.id === projectId)?.name ?? "";
  const slide = reviewObjects?.slide;
  const projectSlides = useEverySlide(
    { project_id: viewedProjectId ?? "" },
    { enabled: slideOutsideTask },
  );
  const listed = slideOutsideTask
    ? projectSlides.slides?.find((row) => row.id === slideId)
    : undefined;
  return {
    taskId,
    slideId,
    task,
    taskName: task?.name ?? "",
    taskSub: task?.due_on ? `${projectName} · due ${formatDue(task.due_on)}` : projectName,
    slideName: slide ? `${slide.label} · ${slide.stain}` : (listed?.label ?? ""),
    folderName: slide?.folder_name ?? listed?.folder_name ?? null,
    objects,
    mergedAway,
    added: reviewObjects?.added ?? [],
    decisions: new Map(
      decisions.map((decision) => [
        decision.object,
        {
          ...(claimHidden ? asAnswered(decision) : decision),
          note: fromMentionTokensOrNull(decision.note, nameOf),
        },
      ]),
    ),
    style: { ...taskStyle, claimHidden },
    classes: (classes ?? []).map((item) => ({ id: item.id, name: item.name, color: item.colour })),
    display: myDisplay ? taskDisplayView(myDisplay, task?.code ?? "") : undefined,
    myDisplay,
    opinion,
    neighbours,
    threads,
    meId: me?.user_id,
    nodeStaging: task?.analysis_template === "sentinel-node",
    slideSize: slide?.width && slide.height ? { width: slide.width, height: slide.height } : null,
    ready: task !== undefined && (reviewObjects !== undefined || slideOutsideTask),
    decisionsReady: decisionsQuery.data !== undefined,
    order,
    readyInSeconds: order === "preparing" ? (answered?.ready_in_seconds ?? null) : null,
    retryOrder: () => void objectsQuery.refetch(),
    needed: [taskQuery, objectsQuery, decisionsQuery, classesQuery],
  };
}
