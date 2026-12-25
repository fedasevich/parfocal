import { type RefObject, useCallback } from "react";
import type { AiEditBridge } from "../annotations/ai-edit.ts";
import { redoesAiFirst, undoesAiFirst, undoesDecisionFirst } from "../annotations/edit-order.ts";
import type { DraftControl } from "../annotations/polygon-layer.tsx";
import type { SmartQueueControl } from "../annotations/smart-layer.tsx";
import type { TextControl } from "../annotations/text-layer.tsx";
import { useBindings } from "../keys/personal-keys.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";
import { inLayer } from "../screens/review/answer-keys.ts";
import type { DecisionUndoBridge } from "./use-decision-undo.ts";

type UndoKeys = {
  readonly draft: RefObject<DraftControl | null>;
  readonly text: RefObject<TextControl | null>;
  readonly smartQueue: RefObject<SmartQueueControl | null>;
  readonly aiBridge: RefObject<AiEditBridge>;
  readonly decisions: RefObject<DecisionUndoBridge>;
  readonly undoEdit: () => void;
  readonly redoEdit: () => void;
  readonly undoOrder: () => number | null;
  readonly redoOrder: () => number | null;
};

export function useUndoKeys({
  draft,
  text,
  smartQueue,
  aiBridge,
  decisions,
  undoEdit,
  redoEdit,
  undoOrder,
  redoOrder,
}: UndoKeys) {
  const bindings = useBindings(["global"], ["undo", "redo"]);
  const onKey = useCallback(
    ({ phase, action }: { phase: string; action: string }) => {
      if (phase !== "press") return;
      if (action === "redo") {
        if (smartQueue.current?.canRedo() === true) {
          smartQueue.current.redo();
          return;
        }
        const aiFirst = redoesAiFirst(aiBridge.current.redoOrder(), redoOrder());
        if (!aiFirst || !aiBridge.current.redo()) redoEdit();
        return;
      }
      if (action !== "undo") return;
      const queued = smartQueue.current;
      const drafting = draft.current;
      const aiOrder = aiBridge.current.undoOrder();
      const drawnOrder = undoOrder();
      const aiFirst = undoesAiFirst(aiOrder, drawnOrder);
      if (queued !== null && queued.count() > 0) queued.pop();
      else if (drafting !== null && drafting.depth() > 0) drafting.pop();
      else if (text.current?.restore() === true) return;
      else if (undoesDecisionFirst(decisions.current.order(), aiOrder, drawnOrder)) {
        if (!inLayer()) decisions.current.undo();
      } else if (!aiFirst || !aiBridge.current.undo()) undoEdit();
    },
    [undoEdit, redoEdit, undoOrder, redoOrder, aiBridge, decisions, draft, text, smartQueue],
  );
  useHotkeys(bindings, onKey);
}
