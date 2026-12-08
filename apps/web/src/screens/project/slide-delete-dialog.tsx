import { useLingui } from "@lingui/react/macro";
import {
  deleteSlides,
  previewSlideDeletion,
  restoreSlides,
  type SlideDeletionPreview,
} from "@parfocal/api-client";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { reasonOf, taskNames } from "./slide-delete-model.ts";
import type { SlideToast } from "./slide-move-action.ts";

export type SlideToDelete = { id: string; title: string };

export function SlideDeleteDialog({
  projectId,
  slides,
  toast,
  onDeleted,
  onClose,
}: {
  projectId: string;
  slides: SlideToDelete[];
  toast: SlideToast;
  onDeleted: (ids: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<SlideDeletionPreview | undefined>();
  const [refusal, setRefusal] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  const ids = slides.map((slide) => slide.id);
  const count = slides.length;
  const first = slides[0]?.title ?? "";
  const key = ids.join(",");

  useEffect(() => {
    let current = true;
    previewSlideDeletion(projectId, { slide_ids: key.split(",") })
      .then((response) => {
        if (current && response.status === 200) setPreview(response.data);
      })
      .catch((error: unknown) => {
        if (current) setRefusal(reasonOf(error));
      });
    return () => {
      current = false;
    };
  }, [projectId, key]);

  const undo = () => {
    void restoreSlides(projectId, { slide_ids: ids })
      .then(() => queryClient.invalidateQueries())
      .then(() => toast(count === 1 ? t`Restored ${first}.` : t`Restored ${count} slides.`))
      .catch((error: unknown) => toast(reasonOf(error)));
  };

  const remove = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      await deleteSlides(projectId, { slide_ids: ids });
      await queryClient.invalidateQueries();
      onDeleted(ids);
      toast(count === 1 ? t`Deleted ${first}.` : t`Deleted ${count} slides.`, undo);
      onClose();
    } catch (error) {
      setFailure(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  const tasks = preview?.tasks ?? [];
  const names = taskNames(tasks);
  const subtitle =
    count === 1
      ? t`${first} leaves the project. You can restore it for 30 days.`
      : t`${count} slides leave the project. You can restore them for 30 days.`;
  const problem = refusal ?? failure;

  return (
    <SmallModal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={count === 1 ? t`Delete slide ${first}?` : t`Delete ${count} slides?`}
      subtitle={subtitle}
      hint={
        problem ? (
          <span role="alert" className="text-bad">
            {problem}
          </span>
        ) : (
          t`The delete is kept in the audit log.`
        )
      }
      primaryLabel={count === 1 ? t`Delete slide` : t`Delete slides`}
      primaryBusy={busy}
      primaryDisabled={refusal !== undefined || preview === undefined}
      onPrimary={() => void remove()}
    >
      {tasks.length > 0 ? (
        <p className="m-0 text-body-sm text-fg-dim" data-testid="slide-delete-tasks">
          {count === 1
            ? t`It has no decisions yet, so it is also removed from ${names}.`
            : t`They have no decisions yet, so they are also removed from ${names}.`}
        </p>
      ) : null}
    </SmallModal>
  );
}
