import { Trans, useLingui } from "@lingui/react/macro";
import { type AiLaunch, renameAiRun } from "@parfocal/api-client";
import { FormField, TextFieldInput } from "@parfocal/ui/components/form-field";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { TextLink } from "@parfocal/ui/components/text-link";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { failureText } from "../project/new-forms-model.ts";
import { useAiRunActions } from "./ai-run-actions.ts";
import { hasResults, modelText, modelTitleOf, RUN_NAME_MAX } from "./ai-runs-model.ts";

export function RunNameDialog({ launch, onClose }: { launch: AiLaunch; onClose: () => void }) {
  const { t } = useLingui();
  const { refresh } = useAiRunActions();
  const [name, setName] = useState(launch.name ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  const trimmed = name.trim();
  const unchanged = trimmed === (launch.name ?? "");
  const title = modelTitleOf(launch);
  const withResults = launch.slides.find((slide) => slide.result_set_id !== null);
  const save = async () => {
    if (unchanged) return;
    setBusy(true);
    setFailure(undefined);
    try {
      await renameAiRun(launch.id, { name: trimmed || null });
      await refresh();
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
      title={t`Rename AI run`}
      subtitle={<span data-phi>{modelText(launch)}</span>}
      error={failure}
      hint={t`Each change is kept in the audit log.`}
      primaryLabel={t`Save name`}
      primaryDisabled={unchanged}
      primaryBusy={busy}
      onPrimary={() => void save()}
    >
      <FormField label={t`Name`} optional help={t`Leave it empty to show ${title} instead.`}>
        <TextFieldInput
          autoFocus
          data-phi
          value={name}
          maxLength={RUN_NAME_MAX}
          onChange={(event) => setName(event.target.value)}
        />
      </FormField>
      {hasResults(launch) && withResults ? (
        <p className="m-0 text-body-sm text-fg-dim" data-testid="run-name-result-sets">
          <Trans>
            This names only the run. Its result sets keep their own name, which prints as the model
            on the report.
          </Trans>{" "}
          <TextLink
            inline
            render={
              <Link
                to="/projects/$projectId"
                params={{ projectId: launch.project_id }}
                search={{ tab: "slides", sets: withResults.slide_id }}
              />
            }
          >
            <Trans>Rename the result set</Trans>
          </TextLink>
        </p>
      ) : null}
    </SmallModal>
  );
}
