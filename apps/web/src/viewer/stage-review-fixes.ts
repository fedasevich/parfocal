import {
  clearReviewEdit,
  type EditDraft,
  getGetReviewedLayerQueryKey,
  getListReviewEditHistoryQueryKey,
  getListReviewObjectsQueryKey,
  mergeReviewObjects,
  type ReviewEdit,
  splitReviewObject,
  useClearReviewEdit,
  useGetReviewedLayer,
  useSaveReviewEdit,
} from "@parfocal/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { geometryOf, type Ring } from "../annotations/ai-edit.ts";
import { okData } from "../screens/placeholder.tsx";
import { ringOfFix } from "./ring-of-fix.ts";

export type ReviewFix = {
  readonly classId: string | null;
  readonly geometry: EditDraft["geometry"];
  readonly deleted: boolean;
  readonly at: string;
};

export type ReviewPart = { readonly object: string; readonly outline: number[] };

export type ReviewFate =
  | { readonly kind: "split"; readonly parts: readonly ReviewPart[] }
  | { readonly kind: "merged"; readonly into: string };

export type ReviewFixes = {
  readonly fixOf: (objectId: string) => ReviewFix | undefined;
  readonly fixed: ReadonlyMap<string, ReviewFix>;
  readonly fates: ReadonlyMap<string, ReviewFate>;
  readonly change: (objectId: string, change: Partial<ReviewFix>) => ReviewFix | undefined;
  readonly restore: (objectId: string, before: ReviewFix | undefined) => void;
  readonly split: (objectId: string, parts: readonly Ring[]) => Promise<boolean>;
  readonly merge: (objects: readonly string[], outline: Ring) => Promise<boolean>;
  readonly unsplit: (objectId: string) => Promise<boolean>;
};

const parentOf = (object: string) => object.replace(/[a-z]+$/, "");

export function fatesOf(edits: readonly ReviewEdit[]): Map<string, ReviewFate> {
  const fates = new Map<string, ReviewFate>();
  for (const edit of edits) {
    if (edit.merged_into !== null)
      fates.set(edit.object, { kind: "merged", into: edit.merged_into });
  }
  for (const edit of edits) {
    const parent = parentOf(edit.object);
    if (parent === edit.object || edit.retired !== null || edit.merged_into !== null) continue;
    const outline = ringOfFix(fixOfEdit(edit));
    if (outline === null) continue;
    const now = fates.get(parent);
    const parts = now?.kind === "split" ? now.parts : [];
    fates.set(parent, { kind: "split", parts: [...parts, { object: edit.object, outline }] });
  }
  return fates;
}

const fixOfEdit = (edit: ReviewEdit): ReviewFix => ({
  classId: edit.class_id,
  geometry: edit.geometry as EditDraft["geometry"],
  deleted: edit.deleted,
  at: edit.updated_at,
});

export function useReviewFixes(
  taskId: string,
  slideId: string,
  enabled: boolean,
  onRejected?: (objectId: string, error: unknown, what: "save" | "restore") => void,
  onTouched?: () => void,
): ReviewFixes {
  const queryClient = useQueryClient();
  const layer = okData(
    useGetReviewedLayer(taskId, slideId, undefined, { query: { enabled } }).data,
  );
  const slideKey = `${taskId}/${slideId}`;
  const [kept, setKept] = useState<{
    readonly slide: string;
    readonly fixes: ReadonlyMap<string, ReviewFix | null>;
  }>({ slide: slideKey, fixes: new Map() });
  const local = kept.slide === slideKey ? kept.fixes : null;
  const fixed = useMemo(() => {
    const all = new Map<string, ReviewFix>();
    for (const edit of layer?.edits ?? []) {
      if (edit.retired === null && edit.merged_into === null) all.set(edit.object, fixOfEdit(edit));
    }
    for (const [objectId, fix] of local ?? []) {
      if (fix === null) all.delete(objectId);
      else all.set(objectId, fix);
    }
    return all;
  }, [layer, local]);
  const fates = useMemo(() => fatesOf(layer?.edits ?? []), [layer]);
  const shownKey = useRef(slideKey);
  shownKey.current = slideKey;
  const refresh = (objectId: string, on = slideId) => {
    void queryClient.invalidateQueries({ queryKey: getGetReviewedLayerQueryKey(taskId, on) });
    void queryClient.invalidateQueries({
      queryKey: getListReviewObjectsQueryKey(taskId, on),
    });
    void queryClient.invalidateQueries({
      queryKey: getListReviewEditHistoryQueryKey(taskId, on, objectId),
    });
  };
  const keep = (objectId: string, fix: ReviewFix | null) => {
    if (shownKey.current !== slideKey) return;
    setKept((now) => ({
      slide: slideKey,
      fixes: new Map(now.slide === slideKey ? now.fixes : []).set(objectId, fix),
    }));
  };
  const forget = (objectIds: readonly string[], on = slideId) =>
    setKept((now) => {
      if (now.slide !== `${taskId}/${on}`) return now;
      const fixes = new Map(now.fixes);
      for (const objectId of objectIds) fixes.delete(objectId);
      return { slide: now.slide, fixes };
    });
  const rejected = useRef(onRejected);
  rejected.current = onRejected;
  const saver = useSaveReviewEdit({
    mutation: {
      scope: { id: `review-edit-${slideKey}` },
      onSuccess: (_answer, { objectId, slideId: on }) => refresh(objectId, on),
      onError: (error, { objectId, slideId: on }) => {
        forget([objectId], on);
        refresh(objectId, on);
        rejected.current?.(objectId, error, "save");
      },
    },
  });
  const clearer = useClearReviewEdit({
    mutation: {
      scope: { id: `review-edit-${slideKey}` },
      onSuccess: (_answer, { objectId, slideId: on }) => refresh(objectId, on),
      onError: (error, { objectId, slideId: on }) => {
        forget([objectId], on);
        refresh(objectId, on);
        rejected.current?.(objectId, error, "restore");
      },
    },
  });
  const put = (objectId: string, fix: ReviewFix) => {
    onTouched?.();
    keep(objectId, fix);
    saver.mutate({
      taskId,
      slideId,
      objectId,
      data: { class_id: fix.classId, geometry: fix.geometry ?? null, deleted: fix.deleted },
    });
  };
  const change = (objectId: string, next: Partial<ReviewFix>) => {
    const before = fixed.get(objectId);
    put(objectId, {
      classId: before?.classId ?? null,
      geometry: before?.geometry ?? null,
      deleted: before?.deleted ?? false,
      ...next,
      at: new Date().toISOString(),
    });
    return before;
  };
  const restore = (objectId: string, before: ReviewFix | undefined) => {
    if (before !== undefined) {
      put(objectId, before);
      return;
    }
    onTouched?.();
    keep(objectId, null);
    clearer.mutate({ taskId, slideId, objectId });
  };
  const reshaper = useMutation({
    scope: { id: `review-edit-${slideKey}` },
    mutationFn: (send: () => Promise<unknown>) => send(),
    onError: () => undefined,
  });
  const settled = async (objectIds: readonly string[], send: () => Promise<unknown>) => {
    onTouched?.();
    try {
      await reshaper.mutateAsync(send);
      return true;
    } catch {
      return false;
    } finally {
      forget(objectIds);
      for (const objectId of objectIds) refresh(objectId);
    }
  };
  const split = (objectId: string, parts: readonly Ring[]) =>
    settled([objectId], () =>
      splitReviewObject(taskId, slideId, objectId, {
        parts: parts.map((ring) => ({ geometry: geometryOf(ring) })),
      }),
    );
  const merge = (objects: readonly string[], outline: Ring) =>
    settled(objects, () =>
      mergeReviewObjects(taskId, slideId, { objects: [...objects], geometry: geometryOf(outline) }),
    );
  const unsplit = (objectId: string) =>
    settled([objectId], () => clearReviewEdit(taskId, slideId, objectId));
  return {
    fixOf: (objectId) => fixed.get(objectId),
    fixed,
    fates,
    change,
    restore,
    split,
    merge,
    unsplit,
  };
}
