import { useLingui } from "@lingui/react/macro";
import { changeSlideDetails } from "@parfocal/api-client";
import { FormField, TextFieldInput } from "@parfocal/ui/components/form-field";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { looseSlideIssues } from "./folder-actions-model.ts";
import { failureText } from "./new-forms-model.ts";
import { slideChange } from "./slide-edits.ts";

export type EditableLooseSlide = {
  id: string;
  label: string;
  stain: string;
};

export function SlideEditDialog({
  slide,
  otherLabels,
  folderName,
  onClose,
}: {
  slide: EditableLooseSlide;
  otherLabels: readonly string[];
  folderName: string | null;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [label, setLabel] = useState(slide.label);
  const [stain, setStain] = useState(slide.stain);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();

  const draft = { id: slide.id, label, stain };
  const issues = looseSlideIssues(draft, otherLabels);
  const trimmedLabel = label.trim();
  const labelError = tried
    ? issues.includes("label-empty")
      ? t`Give the slide a label.`
      : issues.includes("label-taken")
        ? t`Another slide is already labelled ${trimmedLabel}.`
        : undefined
    : undefined;
  const stainError = tried && issues.includes("stain-empty") ? t`Give the stain.` : undefined;
  const blockers = issues.map((issue, index) => ({
    id: `slide-edit-${index}`,
    text:
      issue === "label-empty"
        ? t`Give the slide a label.`
        : issue === "label-taken"
          ? t`Another slide is already labelled ${trimmedLabel}.`
          : t`Give the stain.`,
    goTo: t`Go to the field`,
  }));

  const save = async () => {
    setTried(true);
    if (issues.length > 0) return;
    const change = slideChange(
      { id: slide.id, label: slide.label, barcode: null, stain: slide.stain },
      draft,
    );
    if (change === null) {
      onClose();
      return;
    }
    setBusy(true);
    setFailure(undefined);
    try {
      await changeSlideDetails(slide.id, change);
      await queryClient.invalidateQueries();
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
      title={t`Edit slide`}
      subtitle={
        folderName === null
          ? t`Outside any folder. Label and stain.`
          : t`Folder ${folderName}. Label and stain.`
      }
      hint={
        failure ? (
          <span role="alert" className="text-bad">
            {failure}
          </span>
        ) : (
          t`Every change is kept in the audit log.`
        )
      }
      primaryLabel={t`Save slide`}
      primaryBusy={busy}
      blockers={tried ? blockers : []}
      blockersTitle={t`Before you can save`}
      onPrimary={() => void save()}
    >
      <div className="grid gap-3">
        <FormField label={t`Label`} {...(labelError ? { error: labelError } : {})}>
          <TextFieldInput
            autoFocus
            value={label}
            maxLength={200}
            onChange={(event) => setLabel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void save();
            }}
          />
        </FormField>
        <FormField label={t`Stain`} {...(stainError ? { error: stainError } : {})}>
          <TextFieldInput
            value={stain}
            maxLength={60}
            onChange={(event) => setStain(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void save();
            }}
          />
        </FormField>
      </div>
    </SmallModal>
  );
}
