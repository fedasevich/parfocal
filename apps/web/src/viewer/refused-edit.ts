import { t } from "@lingui/core/macro";
import { ApiError } from "@parfocal/api-client";
import { showUndoToast } from "../shell/undo-toasts.tsx";

export const tellNotTakenBack = (objectId: string) =>
  showUndoToast({ message: t`The change to ${objectId} could not be taken back.` });

export function tellRefusedEdit(objectId: string, error: unknown, what: "save" | "restore") {
  if (what === "restore") {
    tellNotTakenBack(objectId);
    return;
  }
  const detail = error instanceof ApiError ? (error.problem?.detail ?? error.problem?.title) : null;
  showUndoToast({
    message: detail
      ? t`The outline of ${objectId} was not saved. ${detail}`
      : t`The outline of ${objectId} was not saved.`,
  });
}
