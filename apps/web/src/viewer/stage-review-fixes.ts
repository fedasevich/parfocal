import {
  ApiError,
  clearReviewEdit,
  getClearReviewEditMutationKey,
  getGetReviewedLayerQueryKey,
  getListReviewEditHistoryQueryKey,
  getListReviewObjectsQueryKey,
  getMergeReviewObjectsMutationKey,
  getSaveReviewEditMutationKey,
  getSplitReviewObjectMutationKey,
  mergeReviewObjects,
  saveReviewEdit,
  splitReviewObject,
  useGetReviewedLayer,
} from "@parfocal/api-client";
import type { ToastOffer } from "@parfocal/ui/lib/undo-toaster";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Ring } from "../annotations/ai-edit.ts";
import { warnWhileUnsaved } from "../annotations/unsaved-warning.ts";
import type { Whole } from "../annotations/whole-shape.ts";
import { okData } from "../screens/placeholder.tsx";
import { runMutation } from "../screens/review/use-decision-queue.ts";
import { dismissUndoToast, showUndoToast } from "../shell/undo-toasts.tsx";
import {
  createReviewEditSaves,
  idleReviewEdits,
  type Regrouped,
  type ReviewEditConflict,
  type ReviewEditSaves,
  type ReviewEditState,
} from "./review-edit-saves.ts";
import { fatesOf, fixOfEdit, type ReviewFate, type ReviewFix } from "./review-fates.ts";

export type { ReviewFate, ReviewFix };

export type ReviewFixes = {
  readonly fixOf: (objectId: string) => ReviewFix | undefined;
  readonly fixed: ReadonlyMap<string, ReviewFix>;
  readonly fates: ReadonlyMap<string, ReviewFate>;
  readonly mark: (objectId: string) => number;
  readonly saving: boolean;
  readonly loaded: boolean;
  readonly change: (
    objectId: string,
    change: Partial<ReviewFix>,
    since?: number,
  ) => ReviewFix | undefined;
  readonly restore: (objectId: string, before: ReviewFix | undefined, since?: number) => void;
  readonly restoreOutline: (
    objectId: string,
    before: ReviewFix | undefined,
    since?: number,
  ) => void;
  readonly tell: (objectId: string, offer: ToastOffer) => void;
  readonly split: (objectId: string, parts: readonly Whole[], outline: Ring) => Promise<Regrouped>;
  readonly merge: (objects: readonly string[], outline: Whole) => Promise<Regrouped>;
  readonly unsplit: (objectId: string, since?: number) => Promise<Regrouped>;
};

type Refused = (objectId: string, error: unknown, what: "save" | "restore") => void;

type Screen = {
  readonly refused: Refused;
  readonly originalOf: (objectId: string) => Ring;
};

type Told = { readonly object: string; readonly toast: number };

type Entry = { readonly saves: ReviewEditSaves; screen: Screen | null; told: Told | null };

const entries = new WeakMap<QueryClient, Map<string, Entry>>();

function conflictOf(error: unknown): ReviewEditState | null {
  if (!(error instanceof ApiError) || error.problem?.code !== "review-edit-changed") return null;
  return (error.problem.current ?? null) as ReviewEditState | null;
}

function savedOr<T>(response: { readonly status: number; readonly data: unknown }, wanted: number) {
  if (response.status !== wanted) throw new Error("The edit was not saved");
  return response.data as T;
}

type Versions = { readonly versions: Readonly<Record<string, number>> };

function entryFor(queryClient: QueryClient, taskId: string, slideId: string): Entry {
  const byKey = entries.get(queryClient) ?? new Map<string, Entry>();
  entries.set(queryClient, byKey);
  const name = `${taskId}/${slideId}`;
  const found = byKey.get(name);
  if (found !== undefined) return found;
  const invalidate = (queryKey: readonly unknown[]) =>
    void queryClient.invalidateQueries({ queryKey });
  const saves = createReviewEditSaves(() => ({
    save: (object, draft) =>
      runMutation(queryClient, getSaveReviewEditMutationKey(), () =>
        saveReviewEdit(taskId, slideId, object, draft),
      ).then((response) => savedOr<Versions>(response, 200)),
    clear: (object, version, keepClass) =>
      runMutation(queryClient, getClearReviewEditMutationKey(), () =>
        clearReviewEdit(taskId, slideId, object, { version, keep_class: keepClass }),
      ).then((response) => savedOr<Versions>(response, 200)),
    split: (object, parts, version) =>
      runMutation(queryClient, getSplitReviewObjectMutationKey(), () =>
        splitReviewObject(taskId, slideId, object, {
          parts: parts.map((geometry) => ({ geometry })),
          version,
        }),
      ).then((response) => savedOr<Versions[]>(response, 201)[0] ?? { versions: {} }),
    merge: (objects, geometry, versions) =>
      runMutation(queryClient, getMergeReviewObjectsMutationKey(), () =>
        mergeReviewObjects(taskId, slideId, { objects: [...objects], geometry, versions }),
      ).then((response) => savedOr<Versions>(response, 201)),
    conflictOf,
    originalOf: (object) => entry.screen?.originalOf(object) ?? [],
    refresh: (objects) => {
      invalidate(getGetReviewedLayerQueryKey(taskId, slideId));
      invalidate(getListReviewObjectsQueryKey(taskId, slideId));
      for (const object of objects)
        invalidate(getListReviewEditHistoryQueryKey(taskId, slideId, object));
    },
    refused: (object, error, what) => entry.screen?.refused(object, error, what),
    held: (object) => {
      if (entry.told?.object === object) dismissUndoToast(entry.told.toast);
    },
  }));
  const entry: Entry = { saves, screen: null, told: null };
  byKey.set(name, entry);
  return entry;
}

const quiet = () => () => undefined;
const idle = () => idleReviewEdits;

export function useReviewEditConflicts(
  taskId: string | null | undefined,
  slideId: string,
): {
  readonly conflicts: readonly ReviewEditConflict[];
  readonly resolve: (conflict: ReviewEditConflict, choice: "mine" | "theirs") => void;
} {
  const queryClient = useQueryClient();
  const saves = taskId ? entryFor(queryClient, taskId, slideId).saves : null;
  const { conflicts } = useSyncExternalStore(saves?.subscribe ?? quiet, saves?.status ?? idle);
  useEffect(() => (saves === null ? undefined : warnWhileUnsaved(saves)), [saves]);
  return { conflicts, resolve: saves?.resolve ?? (() => undefined) };
}

export function useReviewFixes(
  taskId: string,
  slideId: string,
  enabled: boolean,
  screen: Screen,
  onTouched?: () => void,
): ReviewFixes {
  const entry = entryFor(useQueryClient(), taskId, slideId);
  const { saves } = entry;
  useEffect(() => {
    entry.screen = screen;
  });
  const layer = okData(
    useGetReviewedLayer(taskId, slideId, undefined, { query: { enabled } }).data,
  );
  useEffect(() => {
    if (layer !== undefined) saves.read(layer);
  }, [saves, layer]);
  const { local, waiting } = useSyncExternalStore(saves.subscribe, saves.status);
  const fixed = useMemo(() => {
    const all = new Map<string, ReviewFix>();
    for (const edit of layer?.edits ?? []) {
      if (edit.retired === null && edit.merged_into === null) all.set(edit.object, fixOfEdit(edit));
    }
    for (const [objectId, fix] of local) {
      if (fix === null) all.delete(objectId);
      else all.set(objectId, fix);
    }
    return all;
  }, [layer, local]);
  const fates = useMemo(() => fatesOf(layer?.edits ?? []), [layer]);
  const change = (objectId: string, next: Partial<ReviewFix>, since?: number) => {
    const before = fixed.get(objectId);
    onTouched?.();
    const fix = {
      classId: before?.classId ?? null,
      geometry: before?.geometry ?? null,
      deleted: before?.deleted ?? false,
      ...next,
      at: new Date().toISOString(),
    };
    if ("classId" in next || "deleted" in next) saves.put(objectId, fix, since);
    else saves.reshape(objectId, fix, since);
    return before;
  };
  const restore = (objectId: string, before: ReviewFix | undefined, since?: number) => {
    onTouched?.();
    if (before === undefined) saves.clear(objectId, since);
    else saves.put(objectId, before, since);
  };
  const restoreOutline = (objectId: string, before: ReviewFix | undefined, since?: number) => {
    onTouched?.();
    saves.reshape(objectId, before ?? null, since);
  };
  const tell = (object: string, offer: ToastOffer) => {
    if (saves.holds(object)) return;
    entry.told = { object, toast: showUndoToast(offer) };
  };
  return {
    fixOf: (objectId) => fixed.get(objectId),
    fixed,
    fates,
    mark: saves.mark,
    saving: waiting > 0,
    loaded: layer !== undefined,
    change,
    restore,
    restoreOutline,
    tell,
    split: (objectId, parts, outline) => {
      onTouched?.();
      return saves.split(objectId, parts, outline);
    },
    merge: (objects, outline) => {
      onTouched?.();
      return saves.merge(objects, outline);
    },
    unsplit: (objectId, since) => {
      onTouched?.();
      return saves.unsplit(objectId, since);
    },
  };
}
