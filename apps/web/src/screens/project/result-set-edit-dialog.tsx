import { useLingui } from "@lingui/react/macro";
import { type ResultSet, renameProjectResultSets, updateResultSet } from "@parfocal/api-client";
import {
  CheckboxField,
  FormField,
  TextAreaInput,
  TextFieldInput,
} from "@parfocal/ui/components/form-field";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { failureText } from "./new-forms-model.ts";

export function ResultSetEditDialog({ set, onClose }: { set: ResultSet; onClose: () => void }) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [name, setName] = useState(set.name);
  const [note, setNote] = useState(set.note ?? "");
  const [everywhere, setEverywhere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  const renamed = name.trim() !== set.name;
  const changed = renamed || note.trim() !== (set.note ?? "");
  const save = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      const data = { name: name.trim(), note: note.trim() };
      const response =
        everywhere && renamed
          ? await renameProjectResultSets(set.project_id, { from_name: set.name, ...data })
          : await updateResultSet(set.id, data);
      if (response.status >= 300) throw new Error("rejected");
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
      title={t`Edit ${set.name}`}
      subtitle={t`The name prints as the model on the report. A report that is already signed keeps the name it was signed with.`}
      hint={
        failure ? (
          <span role="alert" className="text-bad">
            {failure}
          </span>
        ) : (
          t`Each change is kept in the audit log.`
        )
      }
      primaryLabel={t`Save result set`}
      primaryDisabled={!changed || name.trim() === ""}
      primaryBusy={busy}
      onPrimary={() => void save()}
    >
      <FormField label={t`Name`}>
        <TextFieldInput
          autoFocus
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />
      </FormField>
      {renamed ? (
        <CheckboxField
          label={t`Rename every result set in this project called ${set.name}`}
          checked={everywhere}
          onCheckedChange={setEverywhere}
        />
      ) : null}
      <FormField label={t`Note`}>
        <TextAreaInput
          rows={3}
          maxLength={4000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </FormField>
    </SmallModal>
  );
}
