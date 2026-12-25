import { type RefObject, useCallback } from "react";
import type { AiEditBridge } from "../annotations/ai-edit.ts";
import { redoesAiFirst, undoesAiFirst } from "../annotations/edit-order.ts";
import type { DraftControl } from "../annotations/polygon-layer.tsx";
import type { SmartQueueControl } from "../annotations/smart-layer.tsx";
import type { TextControl } from "../annotations/text-layer.tsx";
import { useBindings } from "../keys/personal-keys.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";

type UndoKeys = {
  readonly draft: RefObject<DraftControl | null>;
  readonly text: RefObject<TextControl | null>;
  readonly smartQueue: RefObject<SmartQueueControl | null>;
  readonly aiBridge: RefObject<AiEditBridge>;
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
      const aiFirst = undoesAiFirst(aiBridge.current.undoOrder(), undoOrder());
      if (queued !== null && queued.count() > 0) queued.pop();
      else if (drafting !== null && drafting.depth() > 0) drafting.pop();
      else if (text.current?.restore() === true) return;
      else if (!aiFirst || !aiBridge.current.undo()) undoEdit();
    },
    [undoEdit, redoEdit, undoOrder, redoOrder, aiBridge, draft, text, smartQueue],
  );
  useHotkeys(bindings, onKey);
}
