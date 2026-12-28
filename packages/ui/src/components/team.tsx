import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { FormField } from "@parfocal/ui/components/form-field";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { AvatarStack, Person, type PersonInfo } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { RadioGroup, RadioGroupItem } from "@parfocal/ui/components/radio-group";
import { Skeleton, SkeletonLine } from "@parfocal/ui/components/skeleton";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { StatusTag, type StatusTone } from "@parfocal/ui/components/tag";
import { TokenField, type TokenItem } from "@parfocal/ui/components/token-field";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";

type ReviewerStatus = "on-track" | "behind" | "not-started" | "away" | "done";

const statusWords: Record<ReviewerStatus, string> = lazyText(() => ({
  "on-track": t`On track`,
  behind: t`Behind`,
  "not-started": t`Not started`,
  away: t`Away`,
  done: t`Done`,
}));

const statusTones: Record<ReviewerStatus, StatusTone> = {
  "on-track": "ok",
  behind: "warn",
  "not-started": "neutral",
  away: "neutral",
  done: "ok",
};

type ReviewerRowProps = React.ComponentProps<"div"> & {
  person: PersonInfo;
  done: number;
  of: number;
  last: string;
  status: ReviewerStatus;
  awayUntil?: string | undefined;
  you?: boolean;
  nudged?: boolean;
  highlight?: boolean;
  hint?: React.ReactNode;
  onNudge?: () => void;
  onReassign?: () => void;
};

function ReviewerRow({
  person,
  done,
  of,
  last,
  status,
  awayUntil,
  you = false,
  nudged = false,
  highlight = false,
  hint,
  onNudge,
  onReassign,
  className,
  ...props
}: ReviewerRowProps) {
  const { t } = useLingui();

  const detail = status === "away" && awayUntil ? `until ${awayUntil}` : last;
  const canNudge = status !== "done" && status !== "away" && !nudged && !you;
  return (
    <div
      data-slot="reviewer-row"
      data-status={status}
      data-highlight={highlight || undefined}
      className={cn(
        "grid min-h-[calc(24px+2*var(--density-cell-y))] grid-cols-[minmax(0,210px)_140px_max-content_minmax(0,1fr)_auto] items-center gap-4 text-body-sm",
        highlight &&
          "-mx-2.5 rounded-lg px-2.5 py-1 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_45%,transparent)]",
        className,
      )}
      {...props}
    >
      <Person person={person} you={you} />
      <ProgressBar
        value={of === 0 ? 0 : (done / of) * 100}
        aria-label={t`${person.name}, ${done} of ${of} slides`}
        tone={status === "done" ? "ok" : "accent"}
      />
      <span className="min-w-16 font-mono whitespace-nowrap text-fg tabular-nums">
        <Trans>
          {done} of {of}
        </Trans>
      </span>
      <span className="flex min-w-0 items-center gap-2.5 text-fg-dim">
        <StatusTag tone={statusTones[status]}>{statusWords[status]}</StatusTag>
        <span className="min-w-0 truncate">
          {detail}
          {nudged ? t` · nudged just now` : ""}
        </span>
      </span>
      <span className="flex justify-end gap-1.5">
        {canNudge ? (
          <Button size="sm" onClick={onNudge}>
            <Icon name="bell" />
            <Trans>Nudge</Trans>
          </Button>
        ) : null}
        {status === "done" ? null : (
          <Button
            size="sm"
            variant={status === "away" ? "primary" : "secondary"}
            onClick={onReassign}
          >
            <Trans>Reassign</Trans>
          </Button>
        )}
      </span>
      {hint ? (
        <div className="col-span-full -mt-1 flex items-center gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-fg">
          <Icon name="info" />
          <span>{hint}</span>
        </div>
      ) : null}
    </div>
  );
}

type TaskBlockProps = Omit<React.ComponentProps<"section">, "title"> & {
  title: string;
  code?: string;
  project: string;
  due?: string | undefined;
  dueIn?: string | undefined;
  overdue?: boolean;
  highlight?: boolean;
  links?: React.ReactNode;
};

function DueText({
  due,
  dueIn,
  overdue,
  className,
}: {
  due: string | undefined;
  dueIn: string | undefined;
  overdue: boolean;
  className?: string;
}) {
  if (due === undefined) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 text-body-sm whitespace-nowrap text-fg-dim",
          className,
        )}
      >
        <Icon name="calendar" />
        <Trans>No due date</Trans>
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-body-sm whitespace-nowrap",
        overdue ? "font-semibold text-bad" : "text-fg-dim",
        className,
      )}
    >
      <Icon name={overdue ? "warn" : "calendar"} className="shrink-0" />
      <span>
        <Trans>Due {due}</Trans>
        {dueIn ? ` · ${dueIn}` : null}
      </span>
    </span>
  );
}

function TaskBlock({
  title,
  code,
  project,
  due,
  dueIn,
  overdue = false,
  highlight = false,
  links,
  className,
  children,
  ...props
}: TaskBlockProps) {
  return (
    <section
      data-slot="task-block"
      data-highlight={highlight || undefined}
      className={cn(
        "grid min-w-0 content-start gap-2.5 rounded-zone border border-surf-edge bg-surf-section p-(--pad-zone)",
        highlight && "border-[color-mix(in_srgb,var(--accent)_45%,transparent)] bg-surf-hl",
        className,
      )}
      {...props}
    >
      <div className="flex min-h-5 items-center justify-between gap-2.5">
        <h3 className="m-0 text-body font-semibold text-fg">
          {code ? (
            <>
              <span className="font-mono tabular-nums">{code}</span> ·{" "}
            </>
          ) : null}
          {title}
        </h3>
        <DueText due={due} dueIn={dueIn} overdue={overdue} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="m-0 text-body-sm leading-[1.45] text-fg-dim">{project}</p>
        {links ? <span className="flex flex-wrap items-center gap-1">{links}</span> : null}
      </div>
      {children}
    </section>
  );
}

type PersonBlockProps = Omit<React.ComponentProps<"section">, "title"> & {
  person: PersonInfo;
  done: number;
  of: number;
  status: ReviewerStatus;
  detail: string;
  taskCount: number;
  you?: boolean;
  highlight?: boolean;
  expanded: boolean;
  onToggle: () => void;
  nudgeTitle?: string | undefined;
  onNudge?: (() => void) | undefined;
  onReassign?: (() => void) | undefined;
};

function PersonBlock({
  person,
  done,
  of,
  status,
  detail,
  taskCount,
  you = false,
  highlight = false,
  expanded,
  onToggle,
  nudgeTitle,
  onNudge,
  onReassign,
  className,
  children,
  ...props
}: PersonBlockProps) {
  const { t } = useLingui();

  return (
    <section
      data-slot="person-block"
      data-status={status}
      data-highlight={highlight || undefined}
      className={cn(
        "@container grid min-w-0 content-start gap-2.5 rounded-zone border border-surf-edge bg-surf-section p-(--pad-zone)",
        highlight && "border-[color-mix(in_srgb,var(--accent)_45%,transparent)] bg-surf-hl",
        className,
      )}
      {...props}
    >
      <div className="grid min-h-[calc(24px+2*var(--density-cell-y))] grid-cols-[minmax(0,1fr)_minmax(3rem,7rem)_max-content_max-content_auto] items-center gap-3 @min-[52rem]:grid-cols-[minmax(0,210px)_140px_max-content_minmax(0,1fr)_auto] @min-[52rem]:gap-4 text-body-sm">
        <Person person={person} you={you} />
        <ProgressBar
          value={of === 0 ? 0 : (done / of) * 100}
          aria-label={t`${person.name}, ${done} of ${of} slides`}
          tone={status === "done" ? "ok" : "accent"}
        />
        <span className="min-w-16 font-mono whitespace-nowrap text-fg tabular-nums">
          <Trans>
            {done} of {of}
          </Trans>
        </span>
        <span className="flex min-w-0 items-center gap-2.5 text-fg-dim">
          <StatusTag tone={statusTones[status]}>{statusWords[status]}</StatusTag>
          <span className="hidden min-w-0 truncate @min-[52rem]:inline">{detail}</span>
        </span>
        <span className="flex items-center justify-end gap-1.5">
          {onNudge ? (
            <Button size="sm" onClick={onNudge} title={nudgeTitle}>
              <Icon name="bell" />
              <Trans>Nudge</Trans>
            </Button>
          ) : null}
          {onReassign ? (
            <Button size="sm" onClick={onReassign}>
              <Trans>Reassign</Trans>
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={expanded}
            onClick={onToggle}
            className="whitespace-nowrap tabular-nums"
          >
            <Icon name="caret" className={cn(expanded && "rotate-180")} />
            {taskCount === 1 ? t`1 task` : t`${taskCount} tasks`}
          </Button>
        </span>
      </div>
      {expanded ? (
        <div className="grid gap-2 border-t border-surf-edge pt-2.5">{children}</div>
      ) : null}
    </section>
  );
}

type PersonTaskLineProps = Omit<React.ComponentProps<"section">, "title"> & {
  code: string;
  title: string;
  project: string;
  due?: string | undefined;
  dueIn?: string | undefined;
  overdue?: boolean;
  done: number;
  of: number;
  last: string;
  status: ReviewerStatus;
  nudged?: boolean;
  highlight?: boolean;
  hint?: React.ReactNode;
  menu?: React.ReactNode;
};

function PersonTaskLine({
  code,
  title,
  project,
  due,
  dueIn,
  overdue = false,
  done,
  of,
  last,
  status,
  nudged = false,
  highlight = false,
  hint,
  menu,
  className,
  ...props
}: PersonTaskLineProps) {
  return (
    <section
      data-slot="person-task-line"
      data-status={status}
      data-highlight={highlight || undefined}
      className={cn(
        "@container grid gap-1.5 rounded-lg border border-line-strong bg-surf-panel px-3 py-2.5 text-body-sm",
        highlight && "border-[color-mix(in_srgb,var(--accent)_55%,transparent)] bg-surf-hl",
        className,
      )}
      {...props}
    >
      <div className="grid grid-cols-[10.5rem_4.5rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 @min-[52rem]:grid-cols-[minmax(0,1fr)_10.5rem_4.5rem_minmax(0,13rem)_10.5rem]">
        <span className="col-span-full min-w-0 @min-[52rem]:col-span-1">
          <b className="text-body font-semibold">
            <span className="font-mono tabular-nums">{code}</span> · {title}
          </b>
          <small className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-fg-dim">
            <span>{project}</span>
          </small>
        </span>
        <DueText
          due={due}
          dueIn={dueIn}
          overdue={overdue}
          className="items-start whitespace-normal"
        />
        <span className="font-mono whitespace-nowrap text-fg tabular-nums">
          <Trans>
            {done} of {of}
          </Trans>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-fg-dim">
          <StatusTag tone={statusTones[status]}>{statusWords[status]}</StatusTag>
          <span className="min-w-0">
            {last}
            {nudged ? t` · nudged just now` : ""}
          </span>
        </span>
        <span className="flex justify-end gap-1.5">{menu}</span>
      </div>
      {hint ? (
        <div className="flex items-center gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-fg">
          <Icon name="info" />
          <span>{hint}</span>
        </div>
      ) : null}
    </section>
  );
}

type DoneTaskRowProps = React.ComponentProps<"div"> & {
  code: string;
  title: string;
  project: string;
  people: PersonInfo[];
  signedOn: string;
  onOpenReport?: () => void;
};

function DoneTaskRow({
  code,
  title,
  project,
  people,
  signedOn,
  onOpenReport,
  className,
  ...props
}: DoneTaskRowProps) {
  return (
    <div
      data-slot="done-task-row"
      className={cn(
        "grid min-h-13 grid-cols-[minmax(0,1fr)_120px_180px_auto] items-center gap-4",
        className,
      )}
      {...props}
    >
      <span className="min-w-0">
        <b className="text-body font-semibold">
          <span className="font-mono tabular-nums">{code}</span> · {title}
        </b>
        <small className="mt-0.5 block text-body-sm text-fg-dim">{project}</small>
      </span>
      <AvatarStack people={people} size={22} max={4} />
      <span className="inline-flex items-center gap-1.5 text-body-sm whitespace-nowrap text-fg-dim">
        <Icon name="check" />
        <Trans>Signed off {signedOn}</Trans>
      </span>
      <Button size="sm" onClick={onOpenReport}>
        <Icon name="file" />
        <Trans>Open the report</Trans>
      </Button>
    </div>
  );
}

type TeamNoMatchProps = React.ComponentProps<"div"> & { onClear?: () => void };

function TeamNoMatch({ onClear, className, children, ...props }: TeamNoMatchProps) {
  return (
    <div
      data-slot="team-no-match"
      className={cn(
        "flex items-center gap-2.5 rounded-zone bg-surf-section p-4.5 text-body-sm text-fg-dim",
        className,
      )}
      {...props}
    >
      <Icon name="search" />
      <span>{children}</span>
      <Button size="sm" onClick={onClear}>
        <Trans>Clear filters</Trans>
      </Button>
    </div>
  );
}

type ConfirmInButtonProps = {
  label: string;
  question: string;
  confirm: string;
  name?: string | undefined;
  icon?: IconName | null;
  size?: React.ComponentProps<typeof Button>["size"];
  variant?: React.ComponentProps<typeof Button>["variant"];
  busy?: boolean;
  onConfirm?: () => void;
  disabled?: boolean;
  title?: string | undefined;
  asking?: boolean;
  onAskingChange?: (asking: boolean) => void;
};

const askingGroup = (question: string, giveUp: () => void) =>
  ({
    role: "group",
    "aria-label": question,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      giveUp();
    },
  }) as const;

function ConfirmInButton({
  label,
  question,
  confirm,
  name,
  icon = "bell",
  size,
  variant,
  busy = false,
  onConfirm,
  disabled = false,
  title,
  asking: askingProp,
  onAskingChange,
}: ConfirmInButtonProps) {
  const [askingState, setAskingState] = useState(false);
  const asking = askingProp ?? askingState;
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const gaveUp = useRef(false);
  const setAsking = (next: boolean) => {
    setAskingState(next);
    onAskingChange?.(next);
  };
  const giveUp = () => {
    gaveUp.current = true;
    setAsking(false);
  };
  useEffect(() => {
    if (asking && pressed.current) cancel.current?.focus();
    if (!asking && gaveUp.current) trigger.current?.focus();
    pressed.current = false;
    gaveUp.current = false;
  }, [asking]);
  const mark = icon === null ? null : <Icon name={icon} />;
  if (!asking || disabled) {
    return (
      <Button
        ref={trigger}
        size={size}
        variant={variant}
        busy={busy}
        aria-label={name}
        onClick={() => {
          pressed.current = true;
          setAsking(true);
        }}
        disabled={disabled}
        title={title}
      >
        {mark}
        {label}
      </Button>
    );
  }
  return (
    <span
      {...askingGroup(question, giveUp)}
      data-slot="confirm-in-button"
      className="inline-flex items-center gap-2.5"
    >
      <span className="text-body-sm font-semibold text-fg">{question}</span>
      <Button ref={cancel} size={size} onClick={giveUp}>
        <Trans>Cancel</Trans>
      </Button>
      <Button
        size={size}
        variant="primary"
        onClick={() => {
          setAsking(false);
          onConfirm?.();
        }}
      >
        {mark}
        {confirm}
      </Button>
    </span>
  );
}

type ReadOnlyPersonProps = { person: PersonInfo; done: number; of: number };

function ReadOnlyPerson({ person, done, of }: ReadOnlyPersonProps) {
  const { t } = useLingui();

  return (
    <div className="flex min-h-6 items-center text-body-sm">
      <Person person={person} sub={t`${done} of ${of} slides done`} />
    </div>
  );
}

const textareaClass =
  "w-full resize-y rounded-ctl border border-line-strong bg-surf-field px-2.5 py-2 text-body-sm leading-[1.45] text-fg outline-none placeholder:text-fg-faint focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)]";

type NudgeModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subtitle: React.ReactNode;
  person: PersonInfo;
  done: number;
  of: number;
  message: string;
  onMessageChange: (message: string) => void;
  onSend: () => void;
  sending?: boolean;
  maxLength?: number;
};

function NudgeModal({
  open,
  onOpenChange,
  subtitle,
  person,
  done,
  of,
  message,
  onMessageChange,
  onSend,
  sending = false,
  maxLength = 500,
}: NudgeModalProps) {
  const { t } = useLingui();

  const empty = message.trim() === "";
  return (
    <SmallModal
      open={open}
      onOpenChange={onOpenChange}
      title={t`Nudge`}
      subtitle={subtitle}
      hint={t`Sent by email and shown at the top of My work.`}
      primaryLabel={t`Send`}
      onPrimary={onSend}
      primaryBusy={sending}
      blockers={empty ? [{ id: "message", text: t`Write a message to send.`, goTo: t`Go to` }] : []}
    >
      <FormField label={t`To`}>
        <ReadOnlyPerson person={person} done={done} of={of} />
      </FormField>
      <FormField label={t`Message`} count={t`${message.length} of ${maxLength}`}>
        <textarea
          aria-label={t`Message`}
          rows={4}
          maxLength={maxLength}
          value={message}
          onChange={(event) => onMessageChange(event.target.value)}
          className={textareaClass}
        />
      </FormField>
    </SmallModal>
  );
}

type ReassignWhat = "rest" | "all";

type ReassignModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subtitle: React.ReactNode;
  from: PersonInfo;
  done: number;
  of: number;
  candidates: TokenItem[];
  to: string | null;
  onToChange: (to: string | null) => void;
  toWarning?: React.ReactNode;
  what: ReassignWhat;
  onWhatChange: (what: ReassignWhat) => void;
  note: string;
  onNoteChange: (note: string) => void;
  onReassign: () => void;
  reassigning?: boolean;
};

function ReassignModal({
  open,
  onOpenChange,
  subtitle,
  from,
  done,
  of,
  candidates,
  to,
  onToChange,
  toWarning,
  what,
  onWhatChange,
  note,
  onNoteChange,
  onReassign,
  reassigning = false,
}: ReassignModalProps) {
  const { t } = useLingui();

  const left = of - done;
  const count = what === "all" ? of : left;
  const first = from.name.split(" ")[0] ?? from.name;
  const options: { value: ReassignWhat; label: string }[] = [
    { value: "rest", label: t`The ${left} slides not started` },
    { value: "all", label: t`All ${of} slides, including ${done} with decisions` },
  ];
  return (
    <SmallModal
      open={open}
      onOpenChange={onOpenChange}
      width={560}
      title={t`Reassign slides`}
      subtitle={subtitle}
      hint={t`Both are told by email.`}
      primaryLabel={t`Reassign ${count} slides`}
      onPrimary={onReassign}
      primaryBusy={reassigning}
      blockers={to ? [] : [{ id: "to", text: t`Pick who takes the slides.`, goTo: t`Go to` }]}
    >
      <FormField label={t`From`}>
        <ReadOnlyPerson person={from} done={done} of={of} />
      </FormField>
      <FormField label={t`To`} warning={toWarning}>
        <TokenField
          label={t`To`}
          placeholder={t`Type a name`}
          items={candidates}
          picked={to ? [to] : []}
          single
          onPickedChange={(ids) => onToChange(ids.at(-1) ?? null)}
        />
      </FormField>
      <FormField label={t`What moves`}>
        <RadioGroup
          aria-label={t`What moves`}
          value={what}
          onValueChange={(value) => onWhatChange(value as ReassignWhat)}
          className="gap-2.5"
        >
          {options.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-start gap-2.5 text-body-sm font-medium text-fg"
            >
              <RadioGroupItem value={option.value} className="mt-0.5" />
              <span>{option.label}</span>
            </label>
          ))}
        </RadioGroup>
        {what === "all" ? (
          <div className="flex items-start gap-1.5 text-body-sm leading-[1.45] text-warn">
            <Icon name="warn" size="xs" className="mt-0.5 shrink-0" />
            <span>
              <Trans>
                {done} slides already have {first}'s decisions. They stay under {first}'s name and
                the new reviewer starts fresh on them.
              </Trans>
            </span>
          </div>
        ) : null}
      </FormField>
      <FormField label={t`Note`} optional count={t`${note.length} of 300`}>
        <textarea
          aria-label={t`Note`}
          rows={2}
          maxLength={300}
          placeholder={t`For both of them`}
          value={note}
          onChange={(event) => onNoteChange(event.target.value)}
          className={textareaClass}
        />
      </FormField>
    </SmallModal>
  );
}

function PersonBlockSkeleton() {
  return (
    <section
      data-slot="person-block-skeleton"
      aria-hidden="true"
      className="@container grid min-w-0 content-start gap-2.5 rounded-zone border border-surf-edge bg-surf-section p-(--pad-zone)"
    >
      <div className="grid min-h-[calc(24px+2*var(--density-cell-y))] grid-cols-[minmax(0,1fr)_minmax(3rem,7rem)_max-content_max-content_auto] items-center gap-3 @min-[52rem]:grid-cols-[minmax(0,210px)_140px_max-content_minmax(0,1fr)_auto] @min-[52rem]:gap-4 text-body-sm">
        <span className="flex items-center gap-2.5">
          <Skeleton className="size-6 flex-none rounded-full" />
          <SkeletonLine width="60%" />
        </span>
        <Skeleton className="h-1 w-full rounded-full" />
        <SkeletonLine width="3.5rem" />
        <SkeletonLine width="40%" />
        <span className="flex justify-end gap-1.5">
          <Skeleton className="h-6 w-14" />
          <Skeleton className="h-6 w-16" />
        </span>
      </div>
    </section>
  );
}

export {
  ConfirmInButton,
  type ConfirmInButtonProps,
  DoneTaskRow,
  type DoneTaskRowProps,
  NudgeModal,
  type NudgeModalProps,
  PersonBlock,
  type PersonBlockProps,
  PersonBlockSkeleton,
  PersonTaskLine,
  type PersonTaskLineProps,
  ReassignModal,
  type ReassignModalProps,
  type ReassignWhat,
  ReviewerRow,
  type ReviewerRowProps,
  type ReviewerStatus,
  statusWords,
  TaskBlock,
  type TaskBlockProps,
  TeamNoMatch,
  type TeamNoMatchProps,
};
