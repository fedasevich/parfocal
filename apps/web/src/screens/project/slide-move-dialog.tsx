import { Trans, useLingui } from "@lingui/react/macro";
import { useListFolders } from "@parfocal/api-client";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { Textarea } from "@parfocal/ui/components/textarea";
import { useState } from "react";
import { okData } from "../placeholder.tsx";
import { failureText } from "./new-forms-model.ts";
import { type SlideToast, useSlideMove } from "./slide-move-action.ts";
import {
  folderIdOfTarget,
  moveErrors,
  moveTitle,
  outsideTarget,
  targetChoices,
} from "./slide-move-model.ts";

const fieldClass =
  "h-7 w-full min-w-0 rounded-ctl border border-line-strong bg-surf-field px-2 text-body-sm text-fg";

export function SlideMoveDialog({
  projectId,
  slideId,
  slideTitle,
  folder,
  toast,
  onClose,
}: {
  projectId: string;
  slideId: string;
  slideTitle: string;
  folder: { id: string; name: string } | null;
  toast: SlideToast;
  onClose: () => void;
}) {
  const { t } = useLingui();

  const move = useSlideMove(toast);
  const folders = okData(useListFolders(projectId).data) ?? [];
  const choices = targetChoices(folders, folder?.id ?? null);
  const [folderId, setFolderId] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  const blockers = moveErrors(folderId, reason).map((text, index) => ({
    id: `move-${index}`,
    text,
    goTo: t`Go to the field`,
  }));
  const save = async () => {
    setTried(true);
    if (blockers.length > 0) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const target = folderIdOfTarget(folderId);
      await move(
        {
          id: slideId,
          title: slideTitle,
          fromFolderId: folder?.id ?? null,
          fromName: folder?.name ?? null,
        },
        { folderId: target, name: choices.find((item) => item.id === target)?.name ?? null },
        reason.trim(),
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
      title={moveTitle(folder !== null)}
      subtitle={
        folder === null
          ? t`${slideTitle} is not in a folder yet.`
          : t`${slideTitle} sits in folder ${folder.name}.`
      }
      hint={
        failure ? (
          <span role="alert" className="text-bad">
            {failure}
          </span>
        ) : (
          t`The move and the reason are kept in the audit log.`
        )
      }
      primaryLabel={folder === null ? t`File slide` : t`Move slide`}
      primaryBusy={busy}
      blockers={tried ? blockers : []}
      blockersTitle={t`Before you can move it`}
      onPrimary={() => void save()}
    >
      <div className="grid gap-3">
        <label className="grid gap-1 text-body-sm text-fg-dim">
          <Trans>Folder</Trans>
          <select
            value={folderId}
            className={fieldClass}
            onChange={(event) => setFolderId(event.target.value)}
          >
            <option value="">
              <Trans>Pick a folder</Trans>
            </option>
            {choices.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
            {folder === null ? null : (
              <option value={outsideTarget}>{t`Outside any folder`}</option>
            )}
          </select>
        </label>
        <div className="grid gap-1 text-body-sm text-fg-dim">
          <label htmlFor="slide-move-reason">
            <Trans>Reason</Trans>
          </label>
          <Textarea
            id="slide-move-reason"
            value={reason}
            maxLength={500}
            rows={3}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      </div>
    </SmallModal>
  );
}
