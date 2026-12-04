import { useLingui } from "@lingui/react/macro";
import { moveSlide } from "@parfocal/api-client";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { failureText } from "./new-forms-model.ts";
import { type MovedSlide, undoReason } from "./slide-move-model.ts";

export type SlideToast = (message: ReactNode, onUndo?: () => void) => void;

export type MoveTarget = { folderId: string | null; name: string | null };

export function useSlideMove(toast: SlideToast) {
  const { t } = useLingui();
  const queryClient = useQueryClient();

  const landed = (title: string, name: string | null) =>
    name === null ? t`${title} is now outside any folder` : t`${title} is now in folder ${name}`;

  const send = async (slideId: string, folderId: string | null, reason: string) => {
    await moveSlide(slideId, { folder_id: folderId, reason });
    await queryClient.invalidateQueries();
  };

  const undo = (slide: MovedSlide) => {
    void send(slide.id, slide.fromFolderId, undoReason(slide.fromName))
      .then(() => toast(landed(slide.title, slide.fromName)))
      .catch((error: unknown) => toast(failureText(error).failure ?? t`The move was not undone`));
  };

  return async (slide: MovedSlide, target: MoveTarget, reason: string) => {
    await send(slide.id, target.folderId, reason);
    toast(landed(slide.title, target.name), () => undo(slide));
  };
}
