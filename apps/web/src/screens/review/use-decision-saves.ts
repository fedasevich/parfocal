import { useLingui } from "@lingui/react/macro";
import {
  getGetReviewedLayerQueryKey,
  getListDecisionsQueryKey,
  type listDecisionsResponse,
  type PolygonGeometry,
  type ReviewDecisionDraft,
  useClearReviewEdit,
  useSaveReviewEdit,
} from "@parfocal/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import { taskTimer } from "../../telemetry/app-events.ts";
import { shownDecision } from "./decision-queue.ts";
import { type Count, decisionBody, type ReviewStyle, shownCall } from "./decision-style.ts";
import { type DecisionBefore, decisionHistoryOf, undoWrites } from "./decision-undo.ts";
import { toMentionTokens } from "./mention-picking.ts";
import type { ReasonBody } from "./note-model.ts";
import type { ReviewSession } from "./review-data.ts";
import type { Answer, Answers } from "./review-state.ts";
import { useDecisionQueue } from "./use-decision-queue.ts";
import { useMentionable } from "./use-mentionable.ts";

export function withoutAnswers(answers: Answers, objectIds: string[]): Answers {
  const next = new Map(answers);
  for (const objectId of objectIds) next.delete(objectId);
  return next;
}

export function useDecisionSaves(
  session: ReviewSession,
  style: ReviewStyle,
  onFailed?: (objectId: string) => void,
) {
  const queryClient = useQueryClient();
  const { t } = useLingui();
  const members = useMentionable();
  const { taskId, slideId, classes, objects } = session;
  const queue = useDecisionQueue(taskId, slideId);
  const failed = useRef(onFailed);
  failed.current = onFailed;
  useEffect(() => queue.onFailed((objectId) => failed.current?.(objectId)), [queue]);
  const history = decisionHistoryOf(queue);
  const listedNow = () => {
    const listed = queryClient.getQueryData<listDecisionsResponse>(
      getListDecisionsQueryKey(taskId, slideId),
    );
    return listed?.status === 200 ? listed.data : undefined;
  };
  const record = (objectIds: readonly string[]) => {
    const listed = listedNow();
    if (listed === undefined) return null;
    const items: DecisionBefore[] = objectIds.map((object) => ({
      object,
      before: listed.find((entry) => entry.object === object) ?? null,
    }));
    return history.record(items);
  };
  const write = (
    objectId: string,
    raw: string,
    value: Count,
    reasons?: Pick<ReviewDecisionDraft, "reasons" | "reason_class_id">,
    note?: string | null,
  ) => {
    const item = objects.find((entry) => entry.object === objectId);
    const draft: ReviewDecisionDraft = {
      ...decisionBody(style, raw, classes, value),
      ...shownCall(item, classes),
      ...reasons,
      ...(note ? { note: toMentionTokens(note, members) } : {}),
    };
    const previous = listedNow()?.find((entry) => entry.object === objectId);
    const retyped = (previous?.reason_class_id ?? null) !== (draft.reason_class_id ?? null);
    const saving = queue.push({
      kind: "save",
      object: objectId,
      draft,
      shown: shownDecision(objectId, item, previous, style, raw, value, draft),
    });
    if (retyped) void saving.then((saved) => (saved ? refreshLayer() : undefined));
    return saving;
  };
  const save = (
    objectId: string,
    raw: string,
    value: Count,
    reasons?: Pick<ReviewDecisionDraft, "reasons" | "reason_class_id">,
    note?: string | null,
  ) => {
    if (objects.find((item) => item.object === objectId)?.kind === "cell") {
      taskTimer.cellDecided(slideId);
    }
    const order = record([objectId]);
    void write(objectId, raw, value, reasons, note);
    return order;
  };
  const saveReasons = (
    objectId: string,
    raw: string,
    value: Count,
    reasons: ReasonBody,
    note?: string | null,
  ) => {
    record([objectId]);
    return write(objectId, raw, value, reasons, note).then((saved) => {
      if (!saved) {
        showUndoToast({
          message: t`The reasons for ${objectId} were not saved. They are back as they were.`,
        });
      }
      return saved;
    });
  };
  const saveAll = async (items: { objectId: string; raw: string }[], value: Count) => {
    if (items.length === 0) return null;
    const previousById = new Map((listedNow() ?? []).map((entry) => [entry.object, entry]));
    const order = record(items.map((item) => item.objectId));
    const batchItems = items.map(({ objectId, raw }) => {
      const item = objects.find((entry) => entry.object === objectId);
      const draft: ReviewDecisionDraft = {
        ...decisionBody(style, raw, classes, value),
        ...shownCall(item, classes),
      };
      return {
        object: objectId,
        draft,
        shown: shownDecision(objectId, item, previousById.get(objectId), style, raw, value, draft),
      };
    });
    const ok = await queue.push({ kind: "save-batch", items: batchItems });
    if (!ok) throw new Error("The decisions were not saved");
    return order;
  };
  const clearAll = async (objectIds: string[]) => {
    if (objectIds.length === 0) return;
    const ok = await queue.push({ kind: "clear-batch", objects: objectIds });
    if (!ok) throw new Error("The undo was not saved");
  };
  const refreshLayer = () =>
    void queryClient.invalidateQueries({ queryKey: getGetReviewedLayerQueryKey(taskId, slideId) });
  const undo = (order: number): readonly string[] | null => {
    const items = history.take(order);
    if (items === null) return null;
    const listed = listedNow() ?? [];
    const retyped = items.some(
      ({ object, before }) =>
        (listed.find((entry) => entry.object === object)?.reason_class_id ?? null) !==
        (before?.reason_class_id ?? null),
    );
    const sent = undoWrites(items, style, classes, objects).map((entry) => queue.push(entry));
    if (retyped) void Promise.all(sent).then(refreshLayer);
    return items.map((item) => item.object);
  };
  const edits = useSaveReviewEdit({ mutation: { onSuccess: refreshLayer } });
  const unedit = useClearReviewEdit({ mutation: { onSuccess: refreshLayer } });
  const saveOutline = (objectId: string, geometry: PolygonGeometry) =>
    edits.mutate({ taskId, slideId, objectId, data: { geometry } });
  const clearOutline = (objectId: string) => unedit.mutate({ taskId, slideId, objectId });
  const restore = (objectId: string, before: Answer | undefined) => {
    if (before === undefined) void queue.push({ kind: "clear", object: objectId });
    else void save(objectId, before.raw, before.value);
  };
  return {
    save,
    saveReasons,
    saveAll,
    restore,
    clearAll,
    saveOutline,
    clearOutline,
    undo,
    history,
  };
}
