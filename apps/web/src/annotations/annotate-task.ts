import type {
  AnnotateSlideStatus,
  LayerObject,
  ProjectClass,
  ResultSet,
  ReviewTaskDetail,
} from "@parfocal/api-client";
import type { SharedAiObject } from "./annotate-task-api.ts";
import type { CheckState } from "./check-state.ts";

export type LayerOrigin = "ai" | "ai-edited" | "ai-confirmed" | "human";

export type AnnotateTask = {
  readonly taskId: string;
  readonly slideId: string;
  readonly resultSetId: string | null;
  readonly runSetIds: readonly string[];
  readonly classes: readonly ProjectClass[] | null;
  readonly slideIds: readonly string[];
  readonly owner: boolean;
  readonly focusObject?: string | undefined;
  readonly readOnly?: boolean;
};

export function annotateTaskOf(
  task: ReviewTaskDetail | undefined,
  slideId: string,
  owner: boolean,
  focusObject?: string,
): AnnotateTask | null {
  if (task === undefined || task.kind !== "annotate") return null;
  const slide = task.slides.find((item) => item.slide_id === slideId);
  if (slide === undefined) return null;
  return {
    taskId: task.id,
    slideId,
    resultSetId: slide.result_set_id,
    runSetIds: slide.run_set_ids ?? [],
    classes: task.classes,
    slideIds: task.slides.map((slide) => slide.slide_id),
    owner,
    focusObject,
  };
}

export function withLookOnly(task: AnnotateTask | null, lookOnly: boolean): AnnotateTask | null {
  return task === null || !lookOnly ? task : { ...task, readOnly: true };
}

export function taskClassesOf(
  snapshot: readonly ProjectClass[] | null | undefined,
  project: readonly ProjectClass[],
): ProjectClass[] {
  return [...(snapshot ?? project)].sort((left, right) => left.key - right.key);
}

export function runsToAddOf(
  sets: readonly ResultSet[],
  task: Pick<AnnotateTask, "resultSetId" | "runSetIds">,
): ResultSet[] {
  const known = new Set([task.resultSetId, ...task.runSetIds]);
  return sets.filter((set) => set.status === "ready" && !known.has(set.id));
}

export const layerKnownOf = (taskId: string | undefined, taskSettled: boolean): boolean =>
  taskId === undefined || taskSettled;

export type AiResultView = {
  readonly available: boolean;
  readonly shown: boolean;
  readonly label: string;
};

export function aiResultViewOf(
  resultSetId: string | null,
  resultName: string | null,
  hidden: boolean,
): AiResultView {
  if (resultSetId === null) {
    return { available: false, shown: false, label: "No AI result on this slide" };
  }
  const name = resultName ?? "AI result";
  return hidden
    ? { available: true, shown: false, label: "AI result hidden" }
    : { available: true, shown: true, label: `AI result on · ${name}` };
}

export type CheckedAiObject = SharedAiObject & {
  readonly check: CheckState;
  readonly origin: LayerOrigin;
  readonly copy: LayerObject | undefined;
};

function checkOfCopy(copy: LayerObject | undefined): CheckState {
  if (copy === undefined) return "unchecked";
  if (copy.deleted_at !== null) return "deleted";
  return copy.origin === "ai-confirmed" ? "confirmed" : "edited";
}

export function aiWithChecks(
  objects: readonly SharedAiObject[],
  layer: readonly LayerObject[],
): CheckedAiObject[] {
  const copies = new Map(
    layer.flatMap((item) => (item.source === null ? [] : [[item.source, item] as const])),
  );
  return objects.map((object) => {
    const copy = copies.get(object.object);
    return {
      ...object,
      check: checkOfCopy(copy),
      origin: copy === undefined ? "ai" : copy.origin,
      copy,
    };
  });
}

export function withPendingChecks(
  objects: readonly CheckedAiObject[],
  pending: ReadonlyMap<string, { readonly deleted: boolean }>,
  confirming: ReadonlySet<string>,
): readonly CheckedAiObject[] {
  if (pending.size === 0 && confirming.size === 0) return objects;
  return objects.map((object) => {
    const waiting = pending.get(object.object);
    if (waiting !== undefined)
      return { ...object, check: waiting.deleted ? "deleted" : "edited" } as const;
    return confirming.has(object.object) ? ({ ...object, check: "confirmed" } as const) : object;
  });
}

export const aiCheckCounts = (objects: readonly CheckedAiObject[]) => ({
  total: objects.length,
  confirmed: objects.filter((object) => object.check === "confirmed").length,
  edited: objects.filter((object) => object.check === "edited").length,
  deleted: objects.filter((object) => object.check === "deleted").length,
});

export type OriginMarkInfo = { readonly origin: LayerOrigin; readonly authorId: string | null };

export function originMarkOf(
  object: Pick<LayerObject, "origin" | "created_by_user_id" | "changed_by_user_id">,
): OriginMarkInfo {
  if (object.origin === "human") return { origin: "human", authorId: object.created_by_user_id };
  return { origin: object.origin, authorId: object.changed_by_user_id };
}

export type ClassCount = { readonly id: string; readonly name: string; readonly count: number };

export function classCountsOf(
  classes: readonly ProjectClass[],
  objects: readonly { readonly class_id: string | null }[],
): ClassCount[] {
  return classes.map((item) => ({
    id: item.id,
    name: item.name,
    count: objects.filter((object) => object.class_id === item.id).length,
  }));
}

export type SlideStep = "open" | "checked" | "signed-off";

export function slideStepOf(status: AnnotateSlideStatus | undefined, me: string | null): SlideStep {
  if (status === undefined) return "open";
  if (status.signed_off_at !== null) return "signed-off";
  const mine = status.experts.find((expert) => expert.user_id === me);
  return mine?.checked_at ? "checked" : "open";
}

export type TaskProgress = {
  readonly total: number;
  readonly checked: number;
  readonly signedOff: number;
  readonly line: string;
};

export function taskProgressOf(
  statuses: readonly (AnnotateSlideStatus | undefined)[],
  me: string | null,
): TaskProgress {
  const steps = statuses.map((status) => slideStepOf(status, me));
  const signedOff = steps.filter((step) => step === "signed-off").length;
  const checked = steps.filter((step) => step !== "open").length;
  const total = statuses.length;
  const line =
    signedOff > 0
      ? `${checked} of ${total === 1 ? "1 slide" : `${total} slides`} checked, ${signedOff} signed off`
      : `${checked} of ${total === 1 ? "1 slide" : `${total} slides`} checked`;
  return { total, checked, signedOff, line };
}

export function showsSignOff(status: AnnotateSlideStatus | undefined, owner: boolean): boolean {
  if (status === undefined) return false;
  if (status.signed_off_at !== null) return true;
  return owner && status.experts.length > 0;
}

export function nextSlideOf(
  slideIds: readonly string[],
  current: string,
  statuses: readonly (AnnotateSlideStatus | undefined)[],
  me: string | null,
): string | null {
  const start = slideIds.indexOf(current);
  for (let step = 1; step < slideIds.length; step += 1) {
    const index = (start + step) % slideIds.length;
    if (slideStepOf(statuses[index], me) === "open") return slideIds[index] ?? null;
  }
  return null;
}
