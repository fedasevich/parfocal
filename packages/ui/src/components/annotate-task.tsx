import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Input } from "@parfocal/ui/components/input";
import { PersonAvatar } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { RadioGroup, RadioRow } from "@parfocal/ui/components/radio-group";
import { Switch } from "@parfocal/ui/components/switch";
import type { PersonInfo } from "@parfocal/ui/lib/avatar-colours";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { defaultSampleSize, sampleSizeLimit, validSampleSize } from "@parfocal/ui/lib/sample-size";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";
import { useId } from "react";

type Origin = "ai" | "ai-edited" | "ai-confirmed" | "human";

const originNames: Record<Origin, string> = lazyText(() => ({
  ai: "AI",
  "ai-edited": "AI, edited",
  "ai-confirmed": "AI, confirmed",
  human: t`By hand`,
}));

const originHints: Record<Origin, string> = lazyText(() => ({
  ai: t`Made by the model and not checked yet`,
  "ai-edited": t`Made by the model, then fixed by an expert`,
  "ai-confirmed": t`Made by the model and kept as it is by an expert`,
  human: t`Drawn or imported by an expert`,
}));

const originTone: Record<Origin, string> = {
  ai: "bg-chrome-3 text-fg-dim",
  "ai-edited": "bg-[color-mix(in_srgb,var(--warn)_16%,transparent)] text-warn",
  "ai-confirmed": "bg-[color-mix(in_srgb,var(--ok)_16%,transparent)] text-ok",
  human: "bg-accent-soft text-accent",
};

type OriginMarkProps = React.ComponentProps<"span"> & {
  origin: Origin;
  author?: PersonInfo | undefined;
};

function OriginMark({ origin, author, className, ...props }: OriginMarkProps) {
  return (
    <span
      data-slot="origin-mark"
      data-origin={origin}
      title={originHints[origin]}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1.25 rounded-full pr-2 pl-1 text-label leading-none font-semibold whitespace-nowrap select-none",
        originTone[origin],
        className,
      )}
      {...props}
    >
      {origin === "human" && author ? (
        <PersonAvatar person={author} size={14} />
      ) : (
        <span
          aria-hidden="true"
          className="inline-grid size-3.5 place-items-center rounded-full bg-current/20"
        >
          {origin === "ai" ? (
            <Icon name="smart" size="xs" />
          ) : (
            <Icon name={origin === "ai-edited" ? "pen" : "check"} size="xs" />
          )}
        </span>
      )}
      {originNames[origin]}
    </span>
  );
}

type HistoryEntry = { id: string; who: PersonInfo | null; what: string; when: string };

type ModelInfo = { name: string; version?: string | null | undefined };

type OriginCardProps = React.ComponentProps<"section"> & {
  objectId: string;
  classLabel: string;
  classColour: string;
  origin: Origin;
  author?: PersonInfo | undefined;
  model?: ModelInfo | undefined;
  history: HistoryEntry[];
};

const modelLabel = (model: ModelInfo) =>
  model.version ? `${model.name} ${model.version}` : model.name;

const authorVerbs: Record<Origin, string> = lazyText(() => ({
  ai: t`Made by`,
  "ai-edited": t`Edited by`,
  "ai-confirmed": t`Kept as it is by`,
  human: t`Drawn by`,
}));

function OriginLines({
  origin,
  author,
  model,
}: Pick<OriginCardProps, "origin" | "author" | "model">) {
  const made =
    model && origin !== "human" ? (
      <p data-slot="origin-model" className="m-0 text-body-sm text-fg-dim">
        <Trans>
          Made by <b className="font-semibold text-fg">{modelLabel(model)}</b>
        </Trans>
      </p>
    ) : null;
  if (!author) {
    return model ? (
      <p data-slot="origin-model" className="m-0 text-body-sm text-fg-dim">
        <Trans>
          Made by <b className="font-semibold text-fg">{modelLabel(model)}</b>, nobody has changed
          it.
        </Trans>
      </p>
    ) : (
      <p className="m-0 text-body-sm text-fg-dim">
        <Trans>Made by the model, nobody has changed it.</Trans>
      </p>
    );
  }
  return (
    <>
      <p data-slot="origin-author" className="m-0 text-body-sm text-fg-dim">
        {authorVerbs[origin]} <b className="font-semibold text-fg">{author.name}</b>
      </p>
      {made}
    </>
  );
}

function OriginCard({
  objectId,
  classLabel,
  classColour,
  origin,
  author,
  model,
  history,
  className,
  ...props
}: OriginCardProps) {
  const { t } = useLingui();

  return (
    <section
      data-slot="origin-card"
      aria-label={t`${objectId} origin and history`}
      className={cn("grid gap-3 rounded-zone border border-line bg-surf-panel p-3.5", className)}
      {...props}
    >
      <header className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-body-sm font-semibold text-fg">
          <i
            aria-hidden="true"
            className="size-2.5 rounded-full"
            style={{ background: classColour }}
          />
          <span className="font-mono">{objectId}</span>
          <span className="font-medium text-fg-dim">{classLabel}</span>
        </span>
        <OriginMark origin={origin} author={author} />
      </header>
      <OriginLines origin={origin} author={author} model={model} />
      <ol aria-label={t`History`} className="m-0 grid list-none gap-2 p-0">
        {history.map((entry) => (
          <li key={entry.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
            {entry.who ? (
              <PersonAvatar person={entry.who} size={18} />
            ) : (
              <span
                aria-hidden="true"
                className="inline-grid size-4.5 place-items-center rounded-full bg-chrome-3 text-fg-dim"
              >
                <Icon name="smart" size="xs" />
              </span>
            )}
            <span className="min-w-0 text-body-sm text-fg">{entry.what}</span>
            <time className="text-caption whitespace-nowrap text-fg-faint tabular-nums">
              {entry.when}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}

type AiResultToggleProps = Omit<React.ComponentProps<"label">, "onChange"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  resultName: string;
  count: number;
};

function AiResultToggle({
  checked,
  onCheckedChange,
  resultName,
  count,
  className,
  ...props
}: AiResultToggleProps) {
  const id = useId();
  return (
    <label
      data-slot="ai-result-toggle"
      className={cn(
        "flex cursor-pointer items-center justify-between gap-3 rounded-zone border border-line bg-surf-panel px-3 py-2.5",
        className,
      )}
      {...props}
    >
      <span className="grid min-w-0 gap-0.5">
        <b id={`${id}-name`} className="text-body-sm font-semibold text-fg">
          <Trans>Show the AI result</Trans>
        </b>
        <small id={`${id}-sub`} className="text-caption text-fg-dim">
          <Trans>
            {resultName} · {count} objects
          </Trans>
        </small>
      </span>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-labelledby={`${id}-name`}
        aria-describedby={`${id}-sub`}
      />
    </label>
  );
}

type CheckCounts = { confirmed: number; edited: number; deleted: number; total: number };

function checkedOf(counts: CheckCounts) {
  return counts.confirmed + counts.edited + counts.deleted;
}

type CheckProgressProps = React.ComponentProps<"div"> & {
  counts: CheckCounts;
  scope: string;
};

function CheckProgress({ counts, scope, className, ...props }: CheckProgressProps) {
  const { t } = useLingui();

  const done = checkedOf(counts);
  return (
    <div data-slot="check-progress" className={cn("grid gap-2", className)} {...props}>
      <ProgressBar
        label={t`${done} of ${counts.total} ${scope} checked`}
        valueText={`${counts.total === 0 ? 0 : Math.round((done / counts.total) * 100)}%`}
        value={done}
        max={Math.max(counts.total, 1)}
        tone={done === counts.total && counts.total > 0 ? "ok" : "accent"}
      />
      <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-caption text-fg-dim">
        <li>
          <Trans>{counts.confirmed} confirmed</Trans>
        </li>
        <li>
          <Trans>{counts.edited} edited</Trans>
        </li>
        <li>
          <Trans>{counts.deleted} deleted</Trans>
        </li>
        <li>
          <Trans>{counts.total - done} left</Trans>
        </li>
      </ul>
    </div>
  );
}

type CheckState = "unchecked" | "confirmed" | "edited" | "deleted";

const checkNames: Record<CheckState, string> = lazyText(() => ({
  unchecked: t`Not checked`,
  confirmed: t`Confirmed`,
  edited: t`Edited`,
  deleted: t`Deleted`,
}));

function CheckStateTag({
  state,
  className,
  ...props
}: React.ComponentProps<"span"> & { state: CheckState }) {
  return (
    <span
      data-slot="check-state-tag"
      data-state={state}
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-full px-2 text-label leading-none font-semibold whitespace-nowrap",
        state === "unchecked" && "bg-chrome-3 text-fg-faint",
        state === "confirmed" && "bg-[color-mix(in_srgb,var(--ok)_16%,transparent)] text-ok",
        state === "edited" && "bg-[color-mix(in_srgb,var(--warn)_16%,transparent)] text-warn",
        state === "deleted" && "bg-[color-mix(in_srgb,var(--bad)_16%,transparent)] text-bad",
        className,
      )}
      {...props}
    >
      {state === "unchecked" ? null : (
        <Icon
          name={state === "confirmed" ? "check" : state === "edited" ? "pen" : "close"}
          size="xs"
        />
      )}
      {checkNames[state]}
    </span>
  );
}

type CheckedCardProps = React.ComponentProps<"section"> & {
  nothingToMark?: boolean;
  summary: string;
  onUndo?: () => void;
  onNext?: () => void;
  nextLabel?: string;
};

function CheckedCard({
  nothingToMark = false,
  summary,
  onUndo,
  onNext,
  nextLabel = t`Next slide`,
  className,
  ...props
}: CheckedCardProps) {
  const { t } = useLingui();

  return (
    <section
      data-slot="checked-card"
      data-nothing={nothingToMark || undefined}
      aria-label={t`Slide checked`}
      className={cn(
        "grid w-88 gap-3 rounded-zone border border-line-strong bg-surf-panel p-4 shadow-[0_8px_24px_rgb(0_0_0/0.35)]",
        className,
      )}
      {...props}
    >
      <header className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="inline-grid size-7 place-items-center rounded-full bg-[color-mix(in_srgb,var(--ok)_18%,transparent)] text-ok"
        >
          <Icon name="check" />
        </span>
        <h3 className="m-0 text-lead font-semibold text-fg">
          {nothingToMark ? t`Nothing to mark` : t`You checked this slide`}
        </h3>
      </header>
      <p className="m-0 text-body-sm text-fg-dim">{summary}</p>
      <footer className="flex items-center justify-between gap-2">
        {onUndo ? (
          <Button size="sm" variant="ghost" onClick={onUndo}>
            <Trans>Reopen for changes</Trans>
          </Button>
        ) : (
          <span />
        )}
        {onNext ? (
          <Button size="sm" variant="primary" onClick={onNext}>
            {nextLabel}
          </Button>
        ) : null}
      </footer>
    </section>
  );
}

type SignOffExpert = { person: PersonInfo; checked: boolean; sub?: string };

type SignOffCardProps = React.ComponentProps<"section"> & {
  slideName?: string;
  experts: SignOffExpert[];
  openThreads: number;
  signedOff?: boolean;
  signingOff?: boolean;
  onSignOff?: () => void;
  onShowThreads?: () => void;
};

function SignOffCard({
  slideName,
  experts,
  openThreads,
  signedOff = false,
  signingOff = false,
  onSignOff,
  onShowThreads,
  className,
  ...props
}: SignOffCardProps) {
  const { t } = useLingui();

  const waiting = experts.filter((expert) => !expert.checked);
  const reason =
    waiting.length > 0
      ? t`${waiting.map((expert) => expert.person.name).join(" and ")} ${waiting.length > 1 ? "have" : "has"} not checked this slide yet`
      : undefined;
  return (
    <section
      data-slot="sign-off-card"
      data-signed={signedOff || undefined}
      aria-label={t`Sign off`}
      className={cn(
        "grid w-104 gap-3.5 rounded-zone border border-line-strong bg-surf-panel p-4 shadow-[0_8px_24px_rgb(0_0_0/0.35)]",
        className,
      )}
      {...props}
    >
      <header className="grid gap-0.5">
        <h3 className="m-0 text-lead font-semibold text-fg">
          {signedOff ? t`Signed off` : t`Sign off this slide`}
        </h3>
        <p className="m-0 text-body-sm text-fg-dim" data-phi="">
          {slideName === undefined
            ? signedOff
              ? t`This slide is locked. Later changes go to the change log.`
              : t`This slide locks for everyone once you sign it off.`
            : signedOff
              ? t`${slideName} is locked. Later changes go to the change log.`
              : t`${slideName} locks for everyone once you sign it off.`}
        </p>
      </header>
      <ul aria-label={t`Experts`} className="m-0 grid list-none gap-2 p-0">
        {experts.map((expert) => (
          <li key={expert.person.name} className="flex items-center gap-2.5">
            <PersonAvatar person={expert.person} size={22} />
            <span className="min-w-0 flex-1 text-body-sm text-fg">{expert.person.name}</span>
            <span
              className={cn(
                "inline-flex items-center gap-1 text-caption font-semibold",
                expert.checked ? "text-ok" : "text-fg-faint",
              )}
            >
              <Icon name={expert.checked ? "check" : "clock"} size="xs" />
              {expert.checked ? (expert.sub ?? t`Checked`) : t`Not yet`}
            </span>
          </li>
        ))}
      </ul>
      {openThreads > 0 && !signedOff ? (
        <Banner
          tone="warn"
          inline
          actions={
            onShowThreads ? (
              <Button size="sm" onClick={onShowThreads}>
                <Trans>Show threads</Trans>
              </Button>
            ) : undefined
          }
        >
          {openThreads === 1
            ? t`1 thread is still open.`
            : t`${openThreads} threads are still open.`}{" "}
          <Trans>They stay open after the sign-off.</Trans>
        </Banner>
      ) : null}
      {signedOff ? null : (
        <footer className="flex items-center justify-between gap-2">
          <small className="min-w-0 text-caption text-fg-faint">{reason ?? ""}</small>
          <Button
            size="sm"
            variant="primary"
            disabled={reason !== undefined}
            busy={signingOff}
            onClick={onSignOff}
            title={reason}
          >
            {openThreads > 0 ? t`Sign off anyway` : t`Sign off`}
          </Button>
        </footer>
      )}
    </section>
  );
}

type PresetKey = "hand" | "run" | "sample" | "regions" | "mixed";

type CheckScopeKind = "none" | "all" | "sample" | "regions";
type CheckOrder = "least-sure" | "position";
type SignOffRule = "require" | "warn";

type CheckOptionValues = {
  scope: CheckScopeKind;
  order: CheckOrder;
  rule: SignOffRule;
  exportUnchecked: boolean;
  hasResult: boolean;
  sampleSize: number;
};

type Preset = { key: PresetKey; title: string; text: string; options: CheckOptionValues };

const annotatePresets: Preset[] = lazyText(() => [
  {
    key: "hand",
    title: t`Annotate by hand`,
    text: t`No result set. Experts draw with the fast tools.`,
    options: {
      scope: "none",
      order: "least-sure",
      rule: "warn",
      exportUnchecked: false,
      hasResult: false,
      sampleSize: defaultSampleSize,
    },
  },
  {
    key: "run",
    title: t`Check a whole-slide run`,
    text: t`Every AI object is checked, least sure first, and all must be checked.`,
    options: {
      scope: "all",
      order: "least-sure",
      rule: "require",
      exportUnchecked: false,
      hasResult: true,
      sampleSize: defaultSampleSize,
    },
  },
  {
    key: "sample",
    title: t`Check a sample`,
    text: t`A random sample is checked, the rest stays unchecked and out of the export.`,
    options: {
      scope: "sample",
      order: "least-sure",
      rule: "require",
      exportUnchecked: false,
      hasResult: true,
      sampleSize: defaultSampleSize,
    },
  },
  {
    key: "regions",
    title: t`Fix AI on selected areas`,
    text: t`Only objects inside the regions you draw are checked.`,
    options: {
      scope: "regions",
      order: "position",
      rule: "require",
      exportUnchecked: false,
      hasResult: true,
      sampleSize: defaultSampleSize,
    },
  },
  {
    key: "mixed",
    title: t`Mixed`,
    text: t`AI is checked least sure first, and experts draw what it missed.`,
    options: {
      scope: "all",
      order: "least-sure",
      rule: "warn",
      exportUnchecked: false,
      hasResult: true,
      sampleSize: defaultSampleSize,
    },
  },
]);

type PresetPickerProps = Omit<React.ComponentProps<"div">, "onChange"> & {
  value: PresetKey;
  onValueChange: (value: PresetKey) => void;
};

function PresetPicker({ value, onValueChange, className, ...props }: PresetPickerProps) {
  const { t } = useLingui();

  return (
    <div data-slot="preset-picker" className={cn("grid gap-2", className)} {...props}>
      <RadioGroup
        aria-label={t`Preset`}
        value={value}
        onValueChange={(next) => onValueChange(next as PresetKey)}
        className="grid gap-2"
      >
        {annotatePresets.map((preset) => (
          <RadioRow
            key={preset.key}
            value={preset.key}
            title={preset.title}
            text={preset.text}
            className={cn(
              "rounded-zone border px-3.5 py-3",
              value === preset.key ? "border-accent bg-accent-soft" : "border-line bg-surf-panel",
            )}
          />
        ))}
      </RadioGroup>
      <small className="text-caption text-fg-dim">
        <Trans>
          A preset only fills in the options. You can change each of them on the next step.
        </Trans>
      </small>
    </div>
  );
}

type CheckOptionsProps = Omit<React.ComponentProps<"div">, "onChange"> & {
  values: CheckOptionValues;
  onValuesChange: (values: CheckOptionValues) => void;
};

type Choice = { value: string; title: string; text: string; disabled?: boolean };

type ChoiceCardsProps = Omit<React.ComponentProps<"fieldset">, "onChange"> & {
  legend: string;
  value: string;
  choices: Choice[];
  onValueChange: (value: string) => void;
};

function ChoiceCards({
  legend,
  value,
  choices,
  onValueChange,
  className,
  ...props
}: ChoiceCardsProps) {
  return (
    <fieldset
      data-slot="choice-cards"
      className={cn("m-0 grid min-w-0 gap-2 border-0 p-0", className)}
      {...props}
    >
      <legend className="mb-2 p-0 text-body-sm font-semibold text-fg">{legend}</legend>
      <RadioGroup
        aria-label={legend}
        value={value}
        onValueChange={(next) => onValueChange(next as string)}
        className="grid gap-2"
      >
        {choices.map((choice) => (
          <RadioRow
            key={choice.value}
            value={choice.value}
            title={choice.title}
            text={choice.text}
            disabled={choice.disabled ?? false}
            className={cn(
              "rounded-zone border px-3.5 py-3",
              value === choice.value ? "border-accent bg-accent-soft" : "border-line bg-surf-panel",
            )}
          />
        ))}
      </RadioGroup>
    </fieldset>
  );
}

const scopePhrase = (values: CheckOptionValues) => {
  if (values.scope === "all") return t`every AI cell`;
  if (values.scope === "sample") return t`a random sample of ${values.sampleSize} AI cells`;
  if (values.scope === "regions") return t`the AI cells inside the areas you draw`;
  return "";
};

function checkSummary(values: CheckOptionValues) {
  const exported = values.exportUnchecked
    ? t`unchecked AI cells are exported marked as not checked`
    : t`unchecked AI cells are left out of the export`;
  if (!values.hasResult) return t`There is no AI result, so experts only draw.`;
  if (values.scope === "none")
    return t`Experts only draw, nobody checks the AI cells, and ${exported}.`;
  const order =
    values.order === "least-sure" ? t`least sure first` : t`from top left to bottom right`;
  const finish =
    values.rule === "require"
      ? t`a slide cannot finish until they are all checked`
      : t`a slide can finish with some left unchecked`;
  return t`Experts check ${scopePhrase(values)}, ${order}, ${finish}, and ${exported}.`;
}

function CheckOptions({ values, onValuesChange, className, ...props }: CheckOptionsProps) {
  const { t } = useLingui();

  const set = (patch: Partial<CheckOptionValues>) => onValuesChange({ ...values, ...patch });
  const noResult = !values.hasResult;
  return (
    <div data-slot="check-options" className={cn("grid gap-5", className)} {...props}>
      <ChoiceCards
        legend={t`What experts check`}
        value={values.scope}
        onValueChange={(next) => set({ scope: next as CheckScopeKind })}
        choices={[
          { value: "none", title: t`Check nothing`, text: t`Experts only draw.` },
          {
            value: "all",
            title: t`Check every AI cell`,
            text: t`Each cell is confirmed, fixed or deleted.`,
            disabled: noResult,
          },
          {
            value: "sample",
            title: t`Check a random sample`,
            text: t`A random sample of cells is checked, the rest stays unchecked.`,
            disabled: noResult,
          },
          {
            value: "regions",
            title: t`Check inside areas I draw`,
            text: t`Only the cells inside those areas.`,
            disabled: noResult,
          },
        ]}
      />
      {values.scope === "sample" ? (
        <label className="grid gap-1.5 text-body-sm font-semibold text-fg">
          <Trans>Sample size</Trans>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={sampleSizeLimit}
            step={1}
            value={Number.isFinite(values.sampleSize) ? values.sampleSize : ""}
            aria-invalid={validSampleSize(values.sampleSize) ? undefined : true}
            onChange={(event) => set({ sampleSize: Number.parseInt(event.target.value, 10) })}
            className="w-32"
          />
          <small className="font-normal text-fg-dim">
            {validSampleSize(values.sampleSize)
              ? t`How many AI cells each slide checks. The sample is the same for every expert.`
              : t`Use a whole number from 1 to ${sampleSizeLimit}.`}
          </small>
        </label>
      ) : null}
      {values.scope === "none" ? (
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>Nothing to check, so the order and the finishing rule do not apply.</Trans>
        </p>
      ) : (
        <>
          <ChoiceCards
            legend={t`Start with`}
            value={values.order}
            onValueChange={(next) => set({ order: next as CheckOrder })}
            choices={[
              {
                value: "least-sure",
                title: t`The cells the AI was least sure of`,
                text: t`The doubtful cells are seen first, while experts are fresh.`,
              },
              {
                value: "position",
                title: t`Top left to bottom right`,
                text: t`Experts sweep the slide in reading order.`,
              },
            ]}
          />
          <ChoiceCards
            legend={t`Finishing a slide`}
            value={values.rule}
            onValueChange={(next) => set({ rule: next as SignOffRule })}
            choices={[
              {
                value: "require",
                title: t`Only when every cell in scope is checked`,
                text: t`The owner cannot sign a slide off while checks are missing.`,
              },
              {
                value: "warn",
                title: t`Allowed with cells left unchecked`,
                text: t`The owner sees a warning and can still sign off.`,
              },
            ]}
          />
        </>
      )}
      <ChoiceCards
        legend={t`Unchecked AI cells in the export`}
        value={values.exportUnchecked ? "include" : "leave-out"}
        onValueChange={(next) => set({ exportUnchecked: next === "include" })}
        choices={[
          {
            value: "leave-out",
            title: t`Leave them out`,
            text: t`The training data holds only cells a person checked or drew.`,
            disabled: noResult,
          },
          {
            value: "include",
            title: t`Export them marked as not checked`,
            text: t`Cells outside the sample or areas are kept, labelled so you can filter them.`,
            disabled: noResult,
          },
        ]}
      />
    </div>
  );
}

type BlindFirstSwitchProps = Omit<React.ComponentProps<"label">, "onChange"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
};

function BlindFirstSwitch({
  checked,
  onCheckedChange,
  className,
  ...props
}: BlindFirstSwitchProps) {
  const { t } = useLingui();

  const id = useId();
  return (
    <label
      data-slot="blind-first-switch"
      className={cn(
        "flex cursor-pointer items-start justify-between gap-4 rounded-zone border border-line bg-surf-panel px-4 py-3.5",
        className,
      )}
      {...props}
    >
      <span className="grid gap-0.5">
        <b id={`${id}-name`} className="text-body-sm font-semibold text-fg">
          <Trans>Blind first</Trans>
        </b>
        <small id={`${id}-sub`} className="text-body-sm text-fg-dim">
          {checked
            ? t`Each expert's new objects stay hidden from colleagues until that expert marks the slide checked. Turning it off later shows everything at once.`
            : t`Experts see each other's work from the start. Turn this on to keep first opinions independent. Turning it on later hides only objects drawn after that, and what is already shown stays shown.`}
        </small>
      </span>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-labelledby={`${id}-name`}
        aria-describedby={`${id}-sub`}
        className="mt-0.5"
      />
    </label>
  );
}

type RunState = "running" | "cancelled" | "done";

type RunProgressProps = React.ComponentProps<"div"> & {
  state: RunState;
  tilesDone: number;
  tilesTotal: number;
  objects: number;
  estimate?: string;
  onCancel?: () => void;
};

function RunProgress({
  state,
  tilesDone,
  tilesTotal,
  objects,
  estimate,
  onCancel,
  className,
  ...props
}: RunProgressProps) {
  const { t } = useLingui();

  const heading =
    state === "running"
      ? t`Running on the whole slide`
      : state === "cancelled"
        ? t`Run cancelled, finished tiles kept`
        : t`Run finished`;
  return (
    <div
      data-slot="run-progress"
      data-state={state}
      className={cn(
        "grid w-92 gap-2.5 rounded-zone border border-line-strong bg-surf-panel p-3.5 shadow-[0_8px_24px_rgb(0_0_0/0.35)]",
        className,
      )}
      {...props}
    >
      <div className="flex items-center justify-between gap-2">
        <b className="text-body-sm font-semibold text-fg">{heading}</b>
        {state === "running" && onCancel ? (
          <Button size="sm" onClick={onCancel}>
            <Trans>Cancel run</Trans>
          </Button>
        ) : null}
      </div>
      <ProgressBar
        label={t`${tilesDone} of ${tilesTotal} tiles finished`}
        valueText={`${objects.toLocaleString("en-US")} objects`}
        value={tilesDone}
        max={tilesTotal}
        tone={state === "running" ? "tiles" : state === "done" ? "ok" : "warn"}
      />
      <small className="text-caption text-fg-dim">
        {state === "running"
          ? t`About ${estimate ?? "a few minutes"} left. Objects appear as each tile finishes.`
          : state === "cancelled"
            ? t`The objects of finished tiles are in the layer and join the check scope.`
            : t`All objects are in the layer and join the check scope.`}
      </small>
    </div>
  );
}

type RunTilesProps = React.ComponentProps<"g"> & {
  columns: number;
  rows: number;
  width: number;
  height: number;
  finished: ReadonlySet<number>;
  runningTile?: number | undefined;
};

function RunTiles({
  columns,
  rows,
  width,
  height,
  finished,
  runningTile,
  ...props
}: RunTilesProps) {
  const { t } = useLingui();

  const tileWidth = width / columns;
  const tileHeight = height / rows;
  const tiles = Array.from({ length: columns * rows }, (_, index) => index);
  return (
    <g data-slot="run-tiles" {...props}>
      {tiles.map((index) => {
        const done = finished.has(index);
        const active = index === runningTile;
        return (
          <rect
            key={index}
            data-tile={index}
            data-state={done ? "finished" : active ? "running" : "waiting"}
            x={(index % columns) * tileWidth}
            y={Math.floor(index / columns) * tileHeight}
            width={tileWidth}
            height={tileHeight}
            fill={done ? t`rgb(52 211 153 / 0.10)` : active ? t`rgb(255 255 255 / 0.12)` : "none"}
            stroke={done ? t`rgb(52 211 153 / 0.7)` : t`rgb(255 255 255 / 0.28)`}
            strokeWidth={done ? 3 : 2}
            strokeDasharray={done ? undefined : "10 8"}
          />
        );
      })}
    </g>
  );
}

type ChangesByMarkerProps = Omit<React.ComponentProps<"button">, "children"> & {
  people: PersonInfo[];
  count: number;
};

function ChangesByMarker({ people, count, className, ...props }: ChangesByMarkerProps) {
  const { t } = useLingui();

  const names = people.map((person) => person.name).join(" and ");
  return (
    <button
      type="button"
      data-slot="changes-by-marker"
      className={cn(
        "inline-flex h-7 cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-surf-panel pr-3 pl-1.5 text-body-sm font-medium text-fg shadow-[0_4px_14px_rgb(0_0_0/0.35)] outline-none hover:bg-chrome-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent",
        className,
      )}
      {...props}
    >
      <span className="inline-flex -space-x-1.5">
        {people.map((person) => (
          <PersonAvatar key={person.name} person={person} size={18} />
        ))}
      </span>
      {count === 1 ? t`1 change` : t`${count} changes`}{" "}
      <Trans>
        by {names}
        <span className="text-accent">Show</span>
      </Trans>
    </button>
  );
}

function ChangedDot({ className, ...props }: React.ComponentProps<"i">) {
  return (
    <i
      data-slot="changed-dot"
      aria-hidden="true"
      className={cn(
        "inline-block size-2 rounded-full bg-accent-fill ring-2 ring-white/80",
        className,
      )}
      {...props}
    />
  );
}

export {
  AiResultToggle,
  type AiResultToggleProps,
  annotatePresets,
  BlindFirstSwitch,
  ChangedDot,
  ChangesByMarker,
  type CheckCounts,
  CheckedCard,
  CheckOptions,
  type CheckOptionValues,
  type CheckOrder,
  CheckProgress,
  type CheckScopeKind,
  type CheckState,
  CheckStateTag,
  ChoiceCards,
  checkedOf,
  checkSummary,
  type HistoryEntry,
  type ModelInfo,
  type Origin,
  OriginCard,
  OriginMark,
  originNames,
  type Preset,
  type PresetKey,
  PresetPicker,
  RunProgress,
  type RunState,
  RunTiles,
  SignOffCard,
  type SignOffExpert,
  type SignOffRule,
};
