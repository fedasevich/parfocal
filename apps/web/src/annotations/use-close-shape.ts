import { useLingui } from "@lingui/react/macro";
import { useCallback } from "react";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { closeOutline } from "./close-outline.ts";

export function useCloseShape(
  save: (points: Float32Array, classKey: string | null) => unknown,
  classKey: string | null,
) {
  const { t } = useLingui();
  return useCallback(
    (points: Float32Array) =>
      closeOutline(
        points,
        (outline) => save(outline, classKey),
        () => showUndoToast({ message: t`The outline crosses itself and could not be cleaned.` }),
      ),
    [save, classKey, t],
  );
}
