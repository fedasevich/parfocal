import { ApiError } from "@parfocal/api-client";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { failureText } from "./project/new-forms-model.ts";

export function refusalText(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError) || error.kind === "network") return fallback;
  return error.problem?.detail ?? error.problem?.title ?? fallback;
}

export function tellFailure(error: unknown) {
  const message = failureText(error).failure;
  if (message !== undefined) showUndoToast({ message });
}
