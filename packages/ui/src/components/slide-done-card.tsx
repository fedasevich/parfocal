import { plural, t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { InlineError } from "@parfocal/ui/components/banner";
import {
  BeforeYouList,
  type Blocker,
  blockerReason,
} from "@parfocal/ui/components/before-you-list";
import { Icon } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { ProgressRing } from "@parfocal/ui/components/progress-meter";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { FilterChip } from "@parfocal/ui/components/tag";
import { cn } from "@parfocal/ui/lib/utils";
import * as React from "react";

type OpinionQuestion = {
  id: string;
  question: string;
  required?: boolean;
  kind: "scale" | "choice" | "yesno" | "text";
  options?: string[];
  scale?: { min: number; max: number; labels: string[] };
  answer?: string;
  missing?: boolean;
};

type SlideDoneCounts = {
  total: number;
  agree: number;
  disagree: number;
  unsure: number;
  open: number;
  added?: number;
};

function doneLine(counts: SlideDoneCounts) {
  const decided = counts.total - counts.open;
  const head = decided === counts.total ? `${counts.total}` : t`${decided} of ${counts.total}`;
  const added = counts.added ? ` ${counts.added} added.` : "";
  const noun = plural(counts.total, { one: "object", other: "objects" });
  return t`${head} ${noun} checked: ${counts.agree} agree, ${counts.disagree} disagree, ${counts.unsure} not sure.${added}`;
}

type AnswerChange = ((id: string, value: string) => void) | undefined;

const lightList = "border-0 bg-transparent p-0";

function QuestionControl({
  question,
  onAnswerChange,
  disabled = false,
}: {
  question: OpinionQuestion;
  onAnswerChange: AnswerChange;
  disabled?: boolean;
}) {
  const { t } = useLingui();

  const change = (value: unknown) => {
    if (!disabled) onAnswerChange?.(question.id, String(value));
  };
  const toggle = (option: string) => change(question.answer === option ? "" : option);
  const picked = onAnswerChange
    ? { value: question.answer ?? "" }
    : question.answer
      ? { value: question.answer }
      : {};
  if (question.kind === "scale") {
    const { min, max, labels } = question.scale ?? { min: 1, max: 5, labels: [] };
    return (
      <SegmentedControl
        aria-label={question.question}
        size="lg"
        fill
        disabled={disabled}
        className="w-full [&>*]:basis-0 [&>*]:flex-col [&>*]:gap-0.5 [&>*]:px-0.5 [&>*]:py-1.5 [&>*]:whitespace-normal"
        {...picked}
        onValueChange={change}
        options={Array.from({ length: max - min + 1 }, (_, step) => {
          const value = String(min + step);
          const caption = labels[step];
          return {
            value,
            disabled,
            label: (
              <>
                <span>{value}</span>
                {caption ? (
                  <span
                    data-slot="scale-step-label"
                    className="text-caption leading-tight font-normal wrap-break-word text-fg-dim"
                  >
                    {caption}
                  </span>
                ) : null}
              </>
            ),
          };
        })}
      />
    );
  }
  if (question.kind === "yesno") {
    return (
      <SegmentedControl
        aria-label={question.question}
        size="lg"
        disabled={disabled}
        className="w-fit"
        {...picked}
        onValueChange={change}
        options={[
          { value: "Yes", label: "Yes", disabled },
          { value: "No", label: "No", disabled },
        ]}
      />
    );
  }
  if (question.kind === "choice") {
    return (
      <div className="flex flex-wrap gap-2">
        {(question.options ?? []).map((option) => (
          <FilterChip
            key={option}
            disabled={disabled}
            pressed={question.answer === option}
            onPressedChange={() => toggle(option)}
          >
            {option}
          </FilterChip>
        ))}
      </div>
    );
  }
  return (
    <textarea
      aria-label={question.question}
      rows={2}
      disabled={disabled}
      placeholder={t`Add a note if you like`}
      {...(onAnswerChange
        ? { value: question.answer ?? "", onChange: (event) => change(event.target.value) }
        : { defaultValue: question.answer })}
      className="w-full resize-y rounded-ctl border border-line-strong bg-surf-field px-2.5 py-2 text-body-sm leading-[1.45] text-fg outline-none placeholder:text-fg-faint focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-50"
    />
  );
}

type SlideDoneCardProps = React.ComponentProps<"div"> & {
  slideNumber: number;
  counts: SlideDoneCounts;
  questions: OpinionQuestion[];
  blockers?: Blocker[];
  unsure?: Blocker[];
  submitLabel: string;
  failed?: boolean;
  warning?: string | undefined;
  lockedReason?: string;
  readOnly?: string | undefined;
  panel?: boolean;
  formOnly?: boolean;
  onSubmit?: () => void;
  onAnswerChange?: AnswerChange;
};

function SlideDoneCard({
  slideNumber,
  counts,
  questions,
  blockers = [],
  unsure = [],
  submitLabel,
  failed = false,
  warning,
  lockedReason,
  readOnly,
  panel = false,
  formOnly = false,
  onSubmit,
  onAnswerChange,
  className,
  ...props
}: SlideDoneCardProps) {
  const { t } = useLingui();

  const done = counts.open === 0;
  const off = Boolean(lockedReason) || blockers.length > 0;
  const whyId = React.useId();
  const listId = `${whyId}-list`;
  const reasonId = `${whyId}-reason`;
  const describedBy = failed
    ? undefined
    : lockedReason || blockers.length === 1
      ? reasonId
      : blockers.length
        ? listId
        : undefined;
  const under = failed ? (
    <InlineError>
      <Trans>The review could not be submitted. Nothing was lost, every decision is saved.</Trans>
    </InlineError>
  ) : lockedReason ? (
    <span id={reasonId} className="text-center text-body-sm text-fg-dim">
      {lockedReason}
    </span>
  ) : blockers.length === 1 ? (
    <span id={reasonId} className="text-center text-body-sm text-fg-dim">
      {blockerReason(blockers)}
    </span>
  ) : blockers.length ? null : (
    <span className="text-center text-body-sm text-fg-dim">
      <Trans>Saved as you go. You can change it until the researcher signs off.</Trans>
    </span>
  );
  return (
    <div
      data-slot="slide-done-card"
      data-panel={panel || undefined}
      data-read-only={readOnly === undefined ? undefined : ""}
      data-form-only={formOnly || undefined}
      className={cn("flex flex-col text-fg", panel ? "gap-5" : "gap-6", className)}
      {...props}
    >
      {formOnly ? null : (
        <div className="grid justify-items-start gap-2">
          {done ? (
            <span className="grid size-10 place-items-center rounded-full bg-[color-mix(in_srgb,var(--ok)_16%,transparent)] text-ok">
              <Icon name="check" size="md" />
            </span>
          ) : (
            <ProgressRing
              split={{
                agree: counts.agree,
                disagree: counts.disagree,
                unsure: counts.unsure,
                open: counts.open,
              }}
              size={40}
            />
          )}
          <h2 className={cn("m-0 font-semibold", panel ? "text-body" : "text-title-sm")}>
            {done
              ? t`Slide ${slideNumber} is done`
              : t`${counts.open} left on slide ${slideNumber}`}
          </h2>
          <p className="m-0 text-body-sm leading-[1.45] text-fg-dim">{doneLine(counts)}</p>
        </div>
      )}
      <div className="grid gap-5">
        {readOnly === undefined ? (
          <p data-slot="form-purpose" className="m-0 text-body-sm leading-[1.45] text-fg-dim">
            <Trans>
              Tell the researcher how good the AI result is on this slide. Answers save as you go.
              Submit sends them with your decisions.
            </Trans>
          </p>
        ) : null}
        {questions.map((question) => (
          <div
            key={question.id}
            data-question={question.id}
            data-required={question.required || undefined}
            data-missing={question.missing || undefined}
            className="grid gap-2 rounded-ctl"
          >
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span
                className={cn("text-body font-medium", question.missing ? "text-bad" : "text-fg")}
              >
                {question.question}
              </span>
              {readOnly !== undefined ? null : question.required ? (
                <span
                  data-slot="required-mark"
                  className={cn(
                    "shrink-0 text-caption font-semibold",
                    question.missing ? "text-bad" : "text-accent",
                  )}
                >
                  <Trans>Required</Trans>
                </span>
              ) : (
                <span data-slot="optional-mark" className="shrink-0 text-caption text-fg-faint">
                  <Trans>Optional</Trans>
                </span>
              )}
            </div>
            {readOnly === undefined ? (
              <QuestionControl question={question} onAnswerChange={onAnswerChange} />
            ) : (
              <p data-slot="read-only-answer" className="m-0 text-body-sm text-fg-dim">
                {question.answer ? question.answer : t`No answer`}
              </p>
            )}
          </div>
        ))}
      </div>
      {readOnly === undefined && formOnly ? (
        <BeforeYouList
          data-slot="still-to-answer"
          title={t`Still to answer`}
          showSingle
          className={lightList}
          blockers={questions
            .filter((question) => question.required && !question.answer)
            .map((question) => ({
              id: question.id,
              text: question.question,
              goTo: t`Answer it`,
              target: `[data-question="${question.id}"]`,
            }))}
        />
      ) : null}
      {readOnly === undefined ? null : (
        <p data-slot="read-only-reason" className="m-0 mt-auto text-body-sm text-fg-dim">
          {readOnly}
        </p>
      )}
      {readOnly === undefined && !formOnly ? (
        <SubmitArea
          blockers={blockers}
          unsure={unsure}
          listId={listId}
          warning={warning}
          off={off}
          describedBy={describedBy}
          panel={panel}
          failed={failed}
          submitLabel={submitLabel}
          onSubmit={onSubmit}
          under={under}
        />
      ) : null}
    </div>
  );
}

function SubmitArea({
  blockers,
  unsure,
  listId,
  warning,
  off,
  describedBy,
  panel,
  failed,
  submitLabel,
  onSubmit,
  under,
}: {
  blockers: Blocker[];
  unsure: Blocker[];
  listId: string;
  warning: string | undefined;
  off: boolean;
  describedBy: string | undefined;
  panel: boolean;
  failed: boolean;
  submitLabel: string;
  onSubmit: (() => void) | undefined;
  under: React.ReactNode;
}) {
  const { t } = useLingui();
  return (
    <>
      <BeforeYouList
        id={listId}
        title={t`Before you submit`}
        blockers={blockers}
        className={lightList}
      />
      <BeforeYouList
        data-slot="unsure-list"
        title={t`Still not sure`}
        blockers={unsure}
        showSingle
        className={lightList}
      />
      {warning ? (
        <InlineError tone="warn" role="status" data-slot="submit-warning">
          {warning}
        </InlineError>
      ) : null}
      <div className="mt-auto grid gap-2.5">
        <button
          type="button"
          disabled={off}
          aria-describedby={describedBy}
          onClick={onSubmit}
          className={cn(
            "group/button flex cursor-pointer items-center justify-center gap-2.5 border-0 bg-accent-fill font-semibold text-on-accent outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-[color-mix(in_srgb,var(--accent-fill)_35%,transparent)] disabled:text-fg-dim",
            panel ? "h-10 rounded-ctl text-body" : "h-13.5 rounded-zone text-lead",
          )}
          data-variant="primary"
        >
          {failed ? t`Try again` : submitLabel}
          <Keycap keys="↵" />
        </button>
        {under}
      </div>
    </>
  );
}

export {
  doneLine,
  type OpinionQuestion,
  QuestionControl,
  SlideDoneCard,
  type SlideDoneCardProps,
  type SlideDoneCounts,
};
