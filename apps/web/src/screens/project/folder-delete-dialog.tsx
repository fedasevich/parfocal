import { Trans, useLingui } from "@lingui/react/macro";
import { deleteFolder } from "@parfocal/api-client";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { slideCountBucket } from "./folder-actions-model.ts";
import { failureText } from "./new-forms-model.ts";
import type { SlideToast } from "./slide-move-action.ts";

export function FolderDeleteDialog({
  projectId,
  folder,
  slideCount,
  toast,
  onClose,
}: {
  projectId: string;
  folder: { id: string; name: string };
  slideCount: number;
  toast: SlideToast;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();

  const bucket = slideCountBucket(slideCount);
  const subtitle =
    bucket === "none"
      ? t`This folder has no slides. No slides are deleted.`
      : bucket === "one"
        ? t`1 slide moves directly into the project. No slides are deleted.`
        : t`${slideCount} slides move directly into the project. No slides are deleted.`;

  const remove = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      const response = await deleteFolder(projectId, folder.id);
      const moved = response.status === 200 ? response.data.slides_moved : slideCount;
      await queryClient.invalidateQueries();
      const movedBucket = slideCountBucket(moved);
      toast(
        movedBucket === "none"
          ? t`Deleted folder ${folder.name}.`
          : movedBucket === "one"
            ? t`Deleted folder ${folder.name}. 1 slide moved into the project.`
            : t`Deleted folder ${folder.name}. ${moved} slides moved into the project.`,
      );
      onClose();
    } catch (error) {
      setFailure(failureText(error).failure);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SmallModal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t`Delete folder ${folder.name}?`}
      subtitle={subtitle}
      hint={
        failure ? (
          <span role="alert" className="text-bad">
            {failure}
          </span>
        ) : (
          t`The delete is kept in the audit log.`
        )
      }
      primaryLabel={t`Delete folder`}
      primaryBusy={busy}
      onPrimary={() => void remove()}
    >
      {slideCount > 0 ? (
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>
            If a slide shares a label with one already outside a folder, it gets the next free
            label.
          </Trans>
        </p>
      ) : null}
    </SmallModal>
  );
}
