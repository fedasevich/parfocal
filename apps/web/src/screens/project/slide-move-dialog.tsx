import { Trans, useLingui } from "@lingui/react/macro";
import { useListFolders } from "@parfocal/api-client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { Textarea } from "@parfocal/ui/components/textarea";
import { useState } from "react";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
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
  const foldersQuery = useListFolders(projectId);
  const folders = okData(foldersQuery.data) ?? [];
  const choices = targetChoices(folders, folder?.id ?? null);
  const folderItems = [
    { value: "", label: t`Pick a folder` },
    ...choices.map((item) => ({ value: item.id, label: item.name })),
    ...(folder === null ? [] : [{ value: outsideTarget, label: t`Outside any folder` }]),
  ];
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
      error={failure}
      hint={t`The move and the reason are kept in the audit log.`}
      primaryLabel={folder === null ? t`File slide` : t`Move slide`}
      primaryBusy={busy}
      blockers={tried ? blockers : []}
      blockersTitle={t`Before you can move it`}
      primaryDisabled={failedToLoad(foldersQuery)}
      onPrimary={() => void save()}
    >
      {failedToLoad(foldersQuery) ? (
        <LoadFailed title={<Trans>Folders could not load</Trans>} queries={[foldersQuery]} />
      ) : null}
      <div className="grid gap-3">
        <div className="grid gap-1 text-body-sm text-fg-dim">
          <span>
            <Trans>Folder</Trans>
          </span>
          <Select
            value={folderId}
            onValueChange={(next) => setFolderId(String(next ?? ""))}
            items={folderItems}
          >
            <SelectTrigger size="sm" aria-label={t`Folder`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {folderItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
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
