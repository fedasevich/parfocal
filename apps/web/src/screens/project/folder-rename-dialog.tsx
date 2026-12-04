import { useLingui } from "@lingui/react/macro";
import { renameFolder } from "@parfocal/api-client";
import { FormField, TextFieldInput } from "@parfocal/ui/components/form-field";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { folderNameIssue, folderNameMax } from "./folder-actions-model.ts";
import { failureText } from "./new-forms-model.ts";
import type { SlideToast } from "./slide-move-action.ts";

export function FolderRenameDialog({
  projectId,
  folder,
  toast,
  onClose,
}: {
  projectId: string;
  folder: { id: string; name: string };
  toast: SlideToast;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [name, setName] = useState(folder.name);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();

  const issue = folderNameIssue(name, [], folder.name);
  const errorMessage =
    issue === "empty"
      ? t`Give the folder a name.`
      : issue === "tilde"
        ? t`~ stands for slides outside a folder and cannot be a folder name.`
        : issue === "too-long"
          ? t`Keep the name within 100 characters.`
          : undefined;
  const unchanged = name.trim() === folder.name;

  const submit = async () => {
    setTried(true);
    if (issue !== null) return;
    if (unchanged) {
      onClose();
      return;
    }
    setBusy(true);
    setFailure(undefined);
    try {
      const trimmed = name.trim();
      await renameFolder(projectId, folder.id, { name: trimmed });
      await queryClient.invalidateQueries();
      toast(t`Renamed folder to ${trimmed}.`);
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
      title={t`Rename folder`}
      subtitle={t`Folder ${folder.name}`}
      hint={
        failure ? (
          <span role="alert" className="text-bad">
            {failure}
          </span>
        ) : (
          t`The rename is kept in the audit log.`
        )
      }
      primaryLabel={t`Rename folder`}
      primaryDisabled={unchanged}
      primaryBusy={busy}
      onPrimary={() => void submit()}
    >
      <FormField
        label={t`Name`}
        {...(tried && errorMessage ? { error: errorMessage } : { help: t`up to 100 characters` })}
      >
        <TextFieldInput
          autoFocus
          value={name}
          maxLength={folderNameMax}
          onChange={(event) => {
            setName(event.target.value);
            if (failure !== undefined) setFailure(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") void submit();
          }}
        />
      </FormField>
    </SmallModal>
  );
}
