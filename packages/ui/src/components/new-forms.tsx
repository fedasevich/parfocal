import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { DrawerPanel } from "@parfocal/ui/components/drawer-panel";
import { FormField, TextFieldInput } from "@parfocal/ui/components/form-field";
import { Keycap } from "@parfocal/ui/components/keycap";
import { RadioGroup, RadioRow } from "@parfocal/ui/components/radio-group";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { useReturnFocus } from "@parfocal/ui/hooks/use-return-focus";
import {
  type AnalysisChoice,
  analysisChoices,
  defaultTaxonomyFor,
  folderProblem,
  type NewFolderValues,
  type NewProjectValues,
  projectProblem,
  type TaxonomyOption,
} from "@parfocal/ui/lib/new-forms";
import { useState } from "react";

function Failure({ message }: { message: string | undefined }) {
  return message ? (
    <Hint role="alert" className="text-bad">
      {message}
    </Hint>
  ) : null;
}

type NewProjectFormProps = {
  code: string;
  taxonomies: TaxonomyOption[];
  workspaceTaxonomy?: string | undefined;
  pending?: boolean;
  failure?: string;
  onCreate: (values: NewProjectValues) => void;
  onClose: () => void;
};

function NewProjectForm({
  code,
  taxonomies,
  workspaceTaxonomy,
  pending = false,
  failure,
  onCreate,
  onClose,
}: NewProjectFormProps) {
  useReturnFocus();
  const { t } = useLingui();

  const [name, setName] = useState("");
  const [template, setTemplate] = useState<AnalysisChoice>("sentinel-node");
  const [pickedTaxonomy, setPickedTaxonomy] = useState<string | undefined>(undefined);
  const [tried, setTried] = useState(false);
  const taxonomyId = pickedTaxonomy ?? workspaceTaxonomy ?? defaultTaxonomyFor(template);
  const taxonomy = taxonomies.find((option) => option.id === taxonomyId) ?? taxonomies[0];
  const values: NewProjectValues = { name: name.trim(), template, taxonomy: taxonomyId };
  const problem = tried ? projectProblem(values) : null;
  const submit = () => {
    setTried(true);
    if (projectProblem(values) === null) onCreate(values);
  };
  return (
    <DrawerPanel
      label={t`New project`}
      title={t`New project`}
      hint={t`${code} when created`}
      width={560}
      testId="project-drawer"
      onClose={onClose}
      footer={
        <>
          <Hint>
            <Trans>Settings can change later</Trans>
          </Hint>
          <span className="flex-1" />
          <Failure message={failure} />
          <Button onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button variant="primary" busy={pending} onClick={submit}>
            <Trans>Create and upload</Trans>
          </Button>
        </>
      }
    >
      <Zone title={t`Name`}>
        <FormField
          label={
            <span className="sr-only">
              <Trans>Name</Trans>
            </span>
          }
          error={problem ?? undefined}
        >
          <TextFieldInput
            autoFocus
            value={name}
            placeholder={t`Sentinel nodes, model B validation`}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") submit();
            }}
          />
        </FormField>
      </Zone>
      <Zone title={t`Analysis template`} sub={t`Decides what the review panel adds.`}>
        <RadioGroup
          aria-label={t`Analysis template`}
          value={template}
          onValueChange={(value) => setTemplate(value as AnalysisChoice)}
          className="gap-2.5"
        >
          {analysisChoices.map((choice) => (
            <RadioRow key={choice.id} value={choice.id} title={choice.title} text={choice.text} />
          ))}
        </RadioGroup>
      </Zone>
      <Zone title={t`Classes`} sub={t`Imports map their own class names to these.`}>
        <RadioGroup
          aria-label={t`Class list`}
          value={taxonomy?.id ?? ""}
          onValueChange={(value) => setPickedTaxonomy(String(value))}
          className="gap-2.5"
        >
          {taxonomies.map((option) => (
            <RadioRow
              key={option.id}
              value={option.id}
              title={option.name}
              text={`${option.classes.length} classes`}
            />
          ))}
        </RadioGroup>
        <div
          data-testid="class-list"
          className="flex flex-wrap gap-x-4.5 gap-y-2 text-body-sm text-fg"
        >
          {(taxonomy?.classes ?? []).map((item) => (
            <span key={item.key} className="inline-flex items-center gap-2">
              <i className="size-3 rounded-[3px]" style={{ background: item.colour }} />
              {item.name}
              <Keycap keys={String(item.key)} size="sm" />
            </span>
          ))}
        </div>
      </Zone>
    </DrawerPanel>
  );
}

type NewFolderFormProps = {
  project: { code: string; name: string };
  pending?: boolean;
  failure?: string;
  onCreate: (values: NewFolderValues) => void;
  onClose: () => void;
};

function NewFolderForm({
  project,
  pending = false,
  failure,
  onCreate,
  onClose,
}: NewFolderFormProps) {
  const { t } = useLingui();

  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const problem = folderProblem(name);
  const submit = () => {
    setTried(true);
    if (problem === null) {
      onCreate({ name: name.trim() });
    }
  };
  return (
    <SmallModal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t`New folder`}
      subtitle={t`in ${project.code} · ${project.name}`}
      hint={
        failure ? (
          <span role="alert" className="text-bad">
            {failure}
          </span>
        ) : (
          t`A folder groups slides inside the project. Slides can also stay outside any folder.`
        )
      }
      primaryLabel={t`Create folder`}
      primaryBusy={pending}
      onPrimary={submit}
    >
      <FormField
        label={t`Name`}
        {...(tried && problem ? { error: problem } : { help: t`up to 100 characters` })}
      >
        <TextFieldInput
          autoFocus
          value={name}
          maxLength={100}
          placeholder={t`Batch 7`}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
          }}
        />
      </FormField>
    </SmallModal>
  );
}

export { NewFolderForm, type NewFolderFormProps, NewProjectForm, type NewProjectFormProps };
