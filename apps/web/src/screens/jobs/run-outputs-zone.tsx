import { Trans, useLingui } from "@lingui/react/macro";
import type { ModelOutput, ProjectModel } from "@parfocal/api-client";
import { Checkbox } from "@parfocal/ui/components/checkbox";
import { Icon } from "@parfocal/ui/components/icon";
import { ModelPicker } from "@parfocal/ui/components/model-picker";
import { TextLink } from "@parfocal/ui/components/text-link";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { modelGroups } from "./run-model-parts.ts";
import {
  cellModels,
  colonTypers,
  type OutputChoice,
  type OutputPicks,
  qualityModels,
  suitsText,
  tissueModels,
  toggled,
  tumorModels,
  typesCells,
} from "./run-outputs.ts";

function LicenceLine({ model, output }: { model: ProjectModel | undefined; output: ModelOutput }) {
  if (!model?.licence) return null;
  return (
    <small className="text-caption text-fg-dim" data-testid={`licence-${output}`}>
      <Trans>
        Licence of {model.title}: {model.licence}
      </Trans>
    </small>
  );
}

type ModelLineProps = {
  candidates: ProjectModel[];
  value: string | null;
  onValueChange: (id: string) => void;
  initiallyOpen: boolean;
  footer?: React.ReactNode;
};

function ModelLine({ candidates, value, onValueChange, initiallyOpen, footer }: ModelLineProps) {
  const [open, setOpen] = useState(initiallyOpen);
  const chosen = candidates.find((model) => model.id === value);
  if (candidates.length < 2) {
    return (
      <span className="text-body-sm text-fg">
        {chosen ? <Trans>With {chosen.title}</Trans> : <Trans>No model makes this yet</Trans>}
      </span>
    );
  }
  return (
    <ModelPicker
      groups={modelGroups(candidates)}
      value={value}
      onValueChange={onValueChange}
      open={open}
      onOpenChange={setOpen}
      footer={footer}
    />
  );
}

type OutputRowProps = {
  choice: OutputChoice;
  output: ModelOutput;
  title: string;
  picks: OutputPicks;
  onPicks: (picks: OutputPicks) => void;
  model: ProjectModel | undefined;
  disabled?: boolean;
  children?: React.ReactNode;
};

function OutputRow({
  choice,
  output,
  title,
  picks,
  onPicks,
  model,
  disabled,
  children,
}: OutputRowProps) {
  const id = useId();
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={picks[choice] && !disabled}
        disabled={disabled}
        onCheckedChange={(on) => onPicks(toggled(picks, choice, on))}
      />
      <label htmlFor={id} className="font-medium text-body-sm text-fg">
        {title}
      </label>
      <div className="col-start-2 grid gap-1.5">
        {children}
        {output === "cell-types" ? null : (
          <small className="text-caption text-fg-dim" data-testid={`suits-${output}`}>
            {suitsText(model, output)}
          </small>
        )}
        {output === "cell-types" ? null : <LicenceLine model={model} output={output} />}
      </div>
    </div>
  );
}

type RunOutputsZoneProps = {
  models: ProjectModel[];
  picks: OutputPicks;
  onPicks: (picks: OutputPicks) => void;
  tumorId: string | null;
  onTumorId: (id: string) => void;
  cellId: string | null;
  onCellId: (id: string) => void;
  tissueId: string | null;
  onTissueId: (id: string) => void;
  qualityId: string | null;
  onQualityId: (id: string) => void;
  colon: boolean;
  onColon: (colon: boolean) => void;
  menuOpen: boolean;
};

function ColonChoice({
  typer,
  colon,
  onColon,
}: {
  typer: ProjectModel;
  colon: boolean;
  onColon: (colon: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-2">
        <Checkbox id={id} checked={colon} onCheckedChange={onColon} />
        <label htmlFor={id} className="text-body-sm text-fg">
          <Trans>The slides are colon tissue</Trans>
        </label>
      </div>
      {colon ? (
        <>
          <small className="text-caption text-fg-dim" data-testid="colon-typer">
            <Trans>
              Typed by {typer.title}, which is more accurate on colon and worse elsewhere
            </Trans>
          </small>
          <LicenceLine model={typer} output="cell-types" />
        </>
      ) : null}
    </div>
  );
}

export function RunOutputsZone({
  models,
  picks,
  onPicks,
  tumorId,
  onTumorId,
  cellId,
  onCellId,
  tissueId,
  onTissueId,
  qualityId,
  onQualityId,
  colon,
  onColon,
  menuOpen,
}: RunOutputsZoneProps) {
  const { t } = useLingui();
  const tumors = tumorModels(models);
  const cells = cellModels(models);
  const tissues = tissueModels(models);
  const qualities = qualityModels(models);
  const tumor = tumors.find((model) => model.id === tumorId);
  const cell = cells.find((model) => model.id === cellId);
  const tissue = tissues.find((model) => model.id === tissueId);
  const quality = qualities.find((model) => model.id === qualityId);
  const typing = typesCells(cell);
  const colonTyper = colonTypers(models)[0];
  return (
    <div className="grid gap-3.5">
      <OutputRow
        choice="tumor"
        output="tumor-regions"
        title={t`Tumor regions and heatmap`}
        picks={picks}
        onPicks={onPicks}
        model={tumor}
        disabled={tumors.length === 0}
      >
        <ModelLine
          candidates={tumors}
          value={tumorId}
          onValueChange={onTumorId}
          initiallyOpen={false}
        />
      </OutputRow>
      <OutputRow
        choice="outlines"
        output="cell-outlines"
        title={t`Cell outlines`}
        picks={picks}
        onPicks={onPicks}
        model={cell}
        disabled={cells.length === 0}
      >
        <ModelLine
          candidates={cells}
          value={cellId}
          onValueChange={onCellId}
          initiallyOpen={menuOpen}
          footer={
            <TextLink
              className="flex w-full p-2.5"
              render={<Link to="/admin" search={{ scene: "addmodel" }} />}
            >
              <Icon name="plus" />
              <Trans>Connect your own model</Trans>
            </TextLink>
          }
        />
      </OutputRow>
      <OutputRow
        choice="types"
        output="cell-types"
        title={t`Cell types`}
        picks={picks}
        onPicks={onPicks}
        model={cell}
        disabled={!typing}
      >
        <span className="text-body-sm text-fg">
          {typing && cell ? (
            <Trans>Typed by {cell.title}, with the outlines</Trans>
          ) : (
            <Trans>The model for cells gives no types</Trans>
          )}
        </span>
        {typing && colonTyper ? (
          <ColonChoice typer={colonTyper} colon={colon} onColon={onColon} />
        ) : null}
      </OutputRow>
      <OutputRow
        choice="tissue"
        output="tissue-types"
        title={t`Tissue types`}
        picks={picks}
        onPicks={onPicks}
        model={tissue}
        disabled={tissues.length === 0}
      >
        <ModelLine
          candidates={tissues}
          value={tissueId}
          onValueChange={onTissueId}
          initiallyOpen={false}
        />
      </OutputRow>
      <OutputRow
        choice="quality"
        output="scan-quality"
        title={t`Scan quality`}
        picks={picks}
        onPicks={onPicks}
        model={quality}
        disabled={qualities.length === 0}
      >
        <ModelLine
          candidates={qualities}
          value={qualityId}
          onValueChange={onQualityId}
          initiallyOpen={false}
        />
      </OutputRow>
      <small className="text-caption text-fg-dim">
        {picks.outlines && !picks.types && typing ? (
          <span data-testid="typing-saves">
            <Trans>Without cell types the run saves an estimated 4 to 9 percent of its time.</Trans>
          </span>
        ) : (
          <Trans>
            Tumor regions and cells are two jobs and two result sets. A run always uses the latest
            version, and the result set records which one.
          </Trans>
        )}
      </small>
    </div>
  );
}
