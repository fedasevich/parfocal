import { Trans, useLingui } from "@lingui/react/macro";
import { useSubmitSlideReview } from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import { BeforeYouList, type Blocker } from "@parfocal/ui/components/before-you-list";
import { Button } from "@parfocal/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@parfocal/ui/components/dialog";
import { Icon } from "@parfocal/ui/components/icon";
import { ProgressRing } from "@parfocal/ui/components/progress-meter";
import {
  doneLine,
  type OpinionQuestion,
  QuestionControl,
  type SlideDoneCounts,
} from "@parfocal/ui/components/slide-done-card";
import { Zone } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { AnswersNotSaved } from "../screens/review/answers-not-saved.tsx";
import { addToSplit, type Count, countOf, emptySplit } from "../screens/review/decision-style.ts";
import { opinionQuestions, unsureBlockers } from "../screens/review/guided-blockers.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { markOpinionSubmitted } from "../screens/review/submitted-opinion.ts";
import { useOpenThreadsWarning } from "../screens/review/threads-tab.tsx";
import { decisionQueueFor } from "../screens/review/use-decision-queue.ts";
import { opinionQueueFor, useOpinionDraft } from "../screens/review/use-opinion-draft.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";

export type PendingDecisions = ReadonlyMap<string, Count>;

export function slideDoneCounts(
  session: ReviewSession,
  pending: PendingDecisions = new Map(),
): SlideDoneCounts {
  const split = emptySplit(session.style);
  for (const object of session.objects) {
    const saved = session.decisions.get(object.object);
    addToSplit(split, saved ? countOf(saved) : pending.get(object.object));
  }
  return { ...split, total: session.objects.length, added: session.added.length };
}

export type SlideSubmit = {
  request: () => void;
  confirm: () => void;
  close: () => void;
  dialogOpen: boolean;
  sending: boolean;
  failed: boolean;
  changed: boolean;
  submitted: boolean;
  dismiss: () => void;
};

export function useSlideSubmit(
  taskId: string | null,
  slideId: string,
  hasQuestions: boolean | undefined,
  onSubmitted: () => void,
): SlideSubmit {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const submitReview = useSubmitSlideReview();
  const shownSlide = useRef<string | null>(slideId);
  useEffect(() => {
    shownSlide.current = slideId;
    return () => {
      shownSlide.current = null;
    };
  }, [slideId]);
  const [dialogSlide, setDialogSlide] = useState<string | null>(null);
  const [submittedSlide, setSubmittedSlide] = useState<string | null>(null);
  const [sendingSlides, setSendingSlides] = useState<ReadonlySet<string>>(new Set());
  const [failedSlide, setFailedSlide] = useState<string | null>(null);
  if (submittedSlide !== null && submittedSlide !== slideId) setSubmittedSlide(null);
  if (dialogSlide !== null && dialogSlide !== slideId) setDialogSlide(null);
  if (failedSlide !== null && failedSlide !== slideId) setFailedSlide(null);
  const submitted = submittedSlide === slideId;
  const dialogOpen = dialogSlide === slideId;
  const [changedSlide, setChangedSlide] = useState<string | null>(null);
  if (changedSlide !== null && changedSlide !== slideId) setChangedSlide(null);
  const failed = failedSlide === slideId;
  const sending = sendingSlides.has(slideId);
  const notSent = () => {
    if (shownSlide.current === slideId) setFailedSlide(slideId);
    else
      showUndoToast({
        message: t`The slide you left was not submitted. Nothing was lost. Open it and submit it again.`,
      });
  };
  const runSubmit = async () => {
    if (taskId === null || sending || submitted) return;
    setSendingSlides((now) => new Set(now).add(slideId));
    setFailedSlide(null);
    setChangedSlide(null);
    try {
      const decisionsSaved = await decisionQueueFor(queryClient, taskId, slideId).whenDrained();
      const opinion = opinionQueueFor(queryClient, taskId, slideId);
      const { reloads } = opinion.status();
      const opinionSaved = await opinion.flush();
      if (opinion.status().reloads !== reloads) setChangedSlide(slideId);
      if (!decisionsSaved || !opinionSaved) {
        notSent();
        return;
      }
      await submitReview.mutateAsync({ taskId, slideId });
      await markOpinionSubmitted(queryClient, taskId, slideId);
      if (shownSlide.current !== slideId) return;
      onSubmitted();
      setSubmittedSlide(slideId);
      setDialogSlide(null);
    } catch {
      notSent();
    } finally {
      setSendingSlides((now) => new Set([...now].filter((id) => id !== slideId)));
    }
  };
  const request = () => {
    if (taskId === null || sending || submitted || hasQuestions === undefined) return;
    setFailedSlide(null);
    if (hasQuestions) setDialogSlide(slideId);
    else void runSubmit();
  };
  const close = () => {
    if (sending) return;
    setFailedSlide(null);
    setDialogSlide(null);
  };
  return {
    request,
    confirm: () => void runSubmit(),
    close,
    dialogOpen,
    sending,
    failed,
    changed: changedSlide === slideId,
    submitted,
    dismiss: () => setSubmittedSlide(null),
  };
}

function scaleTargetFor(
  questions: readonly OpinionQuestion[],
  answers: Record<string, string>,
  target: HTMLElement | null,
): OpinionQuestion | undefined {
  const hostId = target?.closest<HTMLElement>("[data-question]")?.dataset.question;
  if (hostId !== undefined) {
    const inside = questions.find((item) => item.id === hostId && item.kind === "scale");
    if (inside !== undefined) return inside;
  }
  return (
    questions.find((item) => item.kind === "scale" && item.required && !answers[item.id]) ??
    questions.find((item) => item.kind === "scale")
  );
}

const isTextField = (target: HTMLElement | null) =>
  target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;

export type SlideSubmitDialogProps = {
  open: boolean;
  slideNumber: number;
  counts: SlideDoneCounts;
  questions: readonly OpinionQuestion[];
  answers: Record<string, string>;
  onAnswerChange: (id: string, value: string) => void;
  unsure?: Blocker[];
  warning?: string | undefined;
  busy: boolean;
  failed: boolean;
  changed?: boolean;
  unsaved?: { saving: boolean; onRetry: () => void } | undefined;
  onSubmit: () => void;
  onClose: () => void;
  returnFocus?: boolean;
};

export function SlideSubmitDialog({
  open,
  slideNumber,
  counts,
  questions,
  answers,
  onAnswerChange,
  unsure = [],
  warning,
  busy,
  failed,
  changed = false,
  unsaved,
  onSubmit,
  onClose,
  returnFocus = true,
}: SlideSubmitDialogProps) {
  const { t } = useLingui();
  const bodyRef = useRef<HTMLDivElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const canSubmit = questions.every(
    (question) => !question.required || Boolean(answers[question.id]),
  );

  const initialFocus = () => {
    const missing = questions.find((question) => question.required && !answers[question.id]);
    if (missing !== undefined) {
      const container = bodyRef.current?.querySelector<HTMLElement>(
        `[data-question="${CSS.escape(missing.id)}"]`,
      );
      const control = container?.querySelector<HTMLElement>(
        '[role="radio"], button, textarea, input',
      );
      if (control) return control;
    }
    if (submitRef.current && !submitRef.current.disabled) return submitRef.current;
    return true;
  };

  const finalFocus = () => {
    if (!returnFocus) return false;
    return document.querySelector<HTMLElement>('[data-testid="top-submit"]') ?? true;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (busy) {
      if (event.key === "Escape" || event.key === "Enter" || /^[0-9]$/.test(event.key)) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    const target = event.target instanceof HTMLElement ? event.target : null;
    const inText = isTextField(target);
    if (!inText && !event.metaKey && !event.ctrlKey && !event.altKey && /^[0-9]$/.test(event.key)) {
      const scaleQuestion = scaleTargetFor(questions, answers, target);
      if (scaleQuestion !== undefined) {
        const min = scaleQuestion.scale?.min ?? 1;
        const max = scaleQuestion.scale?.max ?? 5;
        const value = Number(event.key);
        if (value >= min && value <= max) {
          event.preventDefault();
          event.stopPropagation();
          onAnswerChange(scaleQuestion.id, String(value));
        }
      }
      return;
    }
    if (event.key === "Enter" && !event.altKey && !event.shiftKey) {
      if (inText) {
        if ((event.metaKey || event.ctrlKey) && canSubmit) {
          event.preventDefault();
          event.stopPropagation();
          onSubmit();
        }
        return;
      }
      if (target?.closest('[data-testid="dialog-cancel"], [data-slot="dialog-close"]')) return;
      if (canSubmit) {
        event.preventDefault();
        event.stopPropagation();
        onSubmit();
      }
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent
        data-testid="submit-dialog"
        className="sm:max-w-md"
        showCloseButton={!busy}
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        onKeyDown={handleKeyDown}
      >
        <DialogHeader>
          <DialogTitle>
            <Trans>Submit slide {slideNumber}</Trans>
          </DialogTitle>
          <DialogDescription data-slot="form-purpose">
            <Trans>
              Tell the researcher how good the AI result is on this slide. Answers save as you go.
              Submit sends them with your decisions.
            </Trans>
          </DialogDescription>
          <p data-slot="submit-dialog-counts" className="m-0 text-caption text-fg-dim">
            {doneLine(counts)}
          </p>
        </DialogHeader>
        <div ref={bodyRef} className="grid gap-5">
          {questions.map((question) => (
            <div
              key={question.id}
              data-question={question.id}
              data-required={question.required || undefined}
              className="grid gap-2"
            >
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-body font-medium text-fg">{question.question}</span>
                {question.required ? (
                  <span
                    data-slot="required-mark"
                    className="shrink-0 text-caption font-semibold text-accent"
                  >
                    <Trans>Required</Trans>
                  </span>
                ) : (
                  <span data-slot="optional-mark" className="shrink-0 text-caption text-fg-faint">
                    <Trans>Optional</Trans>
                  </span>
                )}
              </div>
              <QuestionControl
                question={question}
                onAnswerChange={onAnswerChange}
                disabled={busy}
              />
            </div>
          ))}
        </div>
        {unsaved ? <AnswersNotSaved saving={unsaved.saving} onRetry={unsaved.onRetry} /> : null}
        {unsure.length > 0 ? (
          <BeforeYouList
            data-slot="unsure-list"
            title={t`Still not sure`}
            blockers={unsure}
            showSingle
            className="border-0 bg-transparent p-0"
          />
        ) : null}
        {warning ? (
          <InlineError tone="warn" role="status" data-slot="submit-warning">
            {warning}
          </InlineError>
        ) : null}
        {failed && !busy ? (
          <InlineError data-testid="submit-dialog-error">
            {changed ? (
              <Trans>
                The slide was not submitted. Your answers changed somewhere else. Check them, then
                submit again.
              </Trans>
            ) : (
              <Trans>The slide was not submitted. Nothing was lost.</Trans>
            )}
          </InlineError>
        ) : null}
        <DialogFooter>
          <Button variant="secondary" data-testid="dialog-cancel" disabled={busy} onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button
            ref={submitRef}
            variant="primary"
            data-testid="dialog-submit"
            disabled={!canSubmit}
            busy={busy}
            onClick={onSubmit}
          >
            {busy ? (
              <Trans>Submitting</Trans>
            ) : failed ? (
              <Trans>Try again</Trans>
            ) : (
              <Trans>Submit</Trans>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LiveSubmitDialog({
  session,
  submit,
  onGoTo,
}: {
  session: ReviewSession;
  submit: SlideSubmit;
  onGoTo: (object: string) => void;
}) {
  const unsure = session.objects
    .map((item) => item.object)
    .filter((id) => session.decisions.get(id)?.value === "unsure");
  const { answers, change, saving, failed, retry } = useOpinionDraft(session);
  const questions = opinionQuestions(session, answers, []);
  const counts = slideDoneCounts(session);
  const warning = useOpenThreadsWarning(session.taskId, session.slideId);
  return (
    <SlideSubmitDialog
      open={submit.dialogOpen}
      slideNumber={session.neighbours?.position ?? 1}
      counts={counts}
      questions={questions}
      answers={answers}
      onAnswerChange={change}
      warning={warning}
      unsure={unsureBlockers(unsure, (id) => {
        submit.close();
        onGoTo(id);
      })}
      busy={submit.sending}
      failed={submit.failed}
      changed={submit.changed}
      unsaved={failed ? { saving, onRetry: retry } : undefined}
      onSubmit={submit.confirm}
      onClose={submit.close}
      returnFocus={!submit.submitted}
    />
  );
}

export function StageGuidedReadyCard({
  session,
  pending = new Map(),
  counts: givenCounts,
  blockers = [],
  unsure = [],
  lockedReason,
  onOpenSubmit,
  submitted = false,
  sending = false,
}: {
  session: ReviewSession;
  pending?: PendingDecisions;
  counts?: SlideDoneCounts;
  blockers?: Blocker[];
  unsure?: Blocker[];
  lockedReason?: string | undefined;
  onOpenSubmit?: (() => void) | undefined;
  submitted?: boolean;
  sending?: boolean;
}) {
  const { t } = useLingui();
  const counts = givenCounts ?? slideDoneCounts(session, pending);
  const slideNumber = session.neighbours?.position ?? 1;
  const done = counts.open === 0;
  const reasonId = useId();
  const disabled = submitted || Boolean(lockedReason) || blockers.length > 0;
  return (
    <div
      data-testid="guided-ready-card"
      className="grid justify-items-start gap-3 rounded-zone border border-line bg-surf-section p-4 text-fg"
    >
      {done ? (
        <span className="grid size-10 place-items-center rounded-full bg-[color-mix(in_srgb,var(--ok)_16%,transparent)] text-ok">
          <Icon name="check" size="md" />
        </span>
      ) : (
        <ProgressRing split={counts} size={40} />
      )}
      <div className="grid gap-1">
        <h2 className="m-0 text-body font-semibold">
          {submitted
            ? t`Slide ${slideNumber} is submitted`
            : done
              ? t`Slide ${slideNumber} is ready to submit`
              : t`${counts.open} left on slide ${slideNumber}`}
        </h2>
        <p className="m-0 text-body-sm leading-[1.45] text-fg-dim">{doneLine(counts)}</p>
      </div>
      {blockers.length > 0 ? (
        <BeforeYouList
          title={t`Before you submit`}
          blockers={blockers}
          className="w-full border-0 bg-transparent p-0"
        />
      ) : null}
      {unsure.length > 0 ? (
        <BeforeYouList
          data-slot="unsure-list"
          title={t`Still not sure`}
          blockers={unsure}
          showSingle
          className="w-full border-0 bg-transparent p-0"
        />
      ) : null}
      {onOpenSubmit === undefined && lockedReason === undefined ? null : (
        <div className="grid justify-items-start gap-1.5">
          <Button
            variant="primary"
            size="lg"
            data-testid="guided-ready-submit"
            disabled={disabled}
            busy={sending}
            aria-describedby={lockedReason ? reasonId : undefined}
            onClick={onOpenSubmit}
          >
            {submitted ? (
              <Trans>Submitted</Trans>
            ) : sending ? (
              <Trans>Submitting</Trans>
            ) : (
              <Trans>Submit slide</Trans>
            )}
          </Button>
          {lockedReason ? (
            <p id={reasonId} className="m-0 text-body-sm text-fg-dim">
              {lockedReason}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function RecordedOpinion({
  session,
  readOnly,
  className,
}: {
  session: ReviewSession;
  readOnly: string;
  className?: string;
}) {
  const { t } = useLingui();
  const saved = Object.fromEntries(
    Object.entries(session.opinion?.answers ?? {}).map(([key, value]) => [
      key,
      value === true ? "Yes" : value === false ? "No" : String(value),
    ]),
  );
  const questions = opinionQuestions(session, saved, []);
  if (questions.length === 0) return null;
  return (
    <Zone
      data-testid="recorded-opinion"
      data-read-only=""
      className={className}
      title={<Trans>Slide opinion</Trans>}
    >
      <div className="grid gap-3">
        {questions.map((question) => (
          <div key={question.id} data-question={question.id} className="grid gap-1">
            <span className="text-body-sm font-medium text-fg">{question.question}</span>
            <p data-slot="read-only-answer" className="m-0 text-body-sm text-fg-dim">
              {question.answer ? question.answer : t`No answer`}
            </p>
          </div>
        ))}
      </div>
      <p data-slot="read-only-reason" className="m-0 text-caption text-fg-dim">
        {readOnly}
      </p>
    </Zone>
  );
}
