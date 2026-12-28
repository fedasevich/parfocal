import { plural as pluralOf } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetProjectQueryKey,
  setProjectMember,
  type TaskDraft,
  useCreateReviewTask,
  useGetReviewTask,
  useInviteTaskReviewer,
  usePublishOpinionForm,
} from "@parfocal/api-client";
import { annotatePresets } from "@parfocal/ui/components/annotate-task";
import type { LinkRenderer } from "@parfocal/ui/components/app-shell";
import { BeforeYouList } from "@parfocal/ui/components/before-you-list";
import { Button, buttonVariants } from "@parfocal/ui/components/button";
import { FlowBar, FlowPage, type FlowStep } from "@parfocal/ui/components/flow-page";
import { Icon } from "@parfocal/ui/components/icon";
import { SkeletonZone } from "@parfocal/ui/components/skeleton-layouts";
import { Toast } from "@parfocal/ui/components/undo-toast";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useFlowOwner, useKeptFlow } from "../../session/kept-flow.ts";
import { SidebarToggle } from "../../shell/sidebar-toggle.tsx";
import { FlowQueryState } from "../flow-query-state.tsx";
import { okData } from "../placeholder.tsx";
import { decisionSettings } from "../review/decision-style.ts";
import { checkChangeOf, checkPresetOf } from "./annotate-draft.ts";
import { CheckStep } from "./check-step.tsx";
import { duplicatedDraft } from "./duplicate.ts";
import { HowStep } from "./how-step.tsx";
import { AddSlidesModal, PreviewQuestionModal } from "./modals.tsx";
import {
  applyTemplate,
  blockersFor,
  type Draft,
  fieldErrors,
  initialDraft,
  isAnnotate,
  isCount,
  issues,
  type PageKey,
  perSlideOn,
  plural,
  reminderChoices,
  restoreDraft,
  type StepKey,
  sceneDraft,
  sceneStep,
  sendLabel,
  shortDate,
  slidesInTask,
  slidesWithResult,
  stepKeys,
  stepNameFor,
  stepState,
  type TaskData,
  type TaskScene,
  templateOf,
  touchStep,
  undefinedBand,
  whoReviews,
  withSlides,
} from "./model.ts";
import { fieldId } from "./parts.tsx";
import { prefillApplied, prefilledDraft, type TaskPrefill } from "./prefill.ts";
import { isDrawn } from "./result-sets.ts";
import { ReviewersStep } from "./reviewers-step.tsx";
import { SendStep, SentPanel } from "./send-step.tsx";
import { KindStep, SlidesStep, styleOf } from "./steps.tsx";
import { taskDisplayOf } from "./task-display.ts";
import { joiningPeople, scopeFields } from "./task-scope.ts";
import { useTaskData } from "./use-task-data.ts";

export type TaskModal = "addslides" | "dpreview";

export type NewTaskNavigation = {
  step?: PageKey | undefined;
  modal?: TaskModal | undefined;
  task?: string | undefined;
};

type NewTaskScreenProps = {
  projectId: string;
  scene: TaskScene;
  step: PageKey | undefined;
  modal: TaskModal | undefined;
  onNavigate: (to: NewTaskNavigation) => void;
  keep?: boolean;
  sentTask?: string | undefined;
  prefill?: TaskPrefill | undefined;
  onPrefilled?: (() => void) | undefined;
  copyOf?: string | undefined;
  onCopied?: (() => void) | undefined;
};

const reveal: Partial<Record<TaskScene, string>> = {
  decision: "decision",
  locks: "locks.conf",
  noresult: "rset",
  pastdue: "due",
};

function useLinkRenderer(): LinkRenderer {
  const router = useRouter();
  return ({ href, children, ...props }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        void router.navigate({ href });
      }}
    >
      {children}
    </a>
  );
}

export function NewTaskScreen(props: NewTaskScreenProps) {
  const { t } = useLingui();

  const owner = useFlowOwner();
  const { data, pending, queries } = useTaskData(props.projectId);
  if (!data) {
    return (
      <FlowQueryState label={t`the new review task`} pending={pending} steps={6} queries={queries}>
        <SkeletonZone fields={1} />
        <SkeletonZone fields={3} />
        <SkeletonZone fields={2} />
      </FlowQueryState>
    );
  }
  return <NewTaskFlow key={`${props.scene}|${owner}`} owner={owner} data={data} {...props} />;
}

const pinnedSet = (draft: Draft, data: TaskData, slideId: string) =>
  data.resultSets.find((set) => set.id === draft.resultSetId)?.slideSets[slideId] ??
  draft.resultSetId;

function annotateFields(draft: Draft, data: TaskData): Partial<TaskDraft> {
  const fromPreset = annotatePresets.find((item) => item.key === draft.preset)?.options;
  const change = fromPreset ? checkChangeOf(draft.check, fromPreset) : undefined;
  const withResult =
    draft.check.hasResult && !isDrawn(draft.resultSetId) ? slidesWithResult(draft, data) : [];
  return {
    kind: "annotate",
    blinded: false,
    blind_first: draft.blindFirst,
    ai_hidden_first_read: false,
    start_mode: "viewer",
    study_template_id: null,
    study_template_version: null,
    result_sets: withResult.map((slide) => ({
      slide_id: slide.id,
      result_set_id: pinnedSet(draft, data, slide.id),
    })),
    drawn_slide_ids: [],
    scope: { kind: "whole-slide" },
    extra_scopes: [],
    only_inside: null,
    preset: checkPresetOf[draft.preset],
    ...(change ? { check: change } : {}),
  };
}

function countFields(draft: Draft, data: TaskData): TaskDraft {
  const slides = slidesInTask(draft, data);
  const inside = data.rois
    .filter((roi) => draft.count.inside.includes(roi.key))
    .map((roi) => roi.name);
  return {
    kind: "count",
    name: draft.name.trim(),
    ...(draft.description.trim() ? { description: draft.description.trim() } : {}),
    reviewer_ids: draft.reviewers,
    split: "everyone",
    slide_ids: slides.map((slide) => slide.id),
    result_sets: slides.map((slide) => ({
      slide_id: slide.id,
      result_set_id: pinnedSet(draft, data, slide.id),
    })),
    count: { way: draft.count.way, cutoff: draft.count.cutoff, undefined: undefinedBand },
    only_inside: inside.length > 0 ? inside : null,
    blinded: false,
    start_mode: "viewer",
    due_on: draft.due,
    reminder_days: reminderChoices.find((choice) => choice.key === draft.reminders)?.days ?? [],
  };
}

function toTaskDraft(draft: Draft, data: TaskData): TaskDraft {
  if (isCount(draft)) return countFields(draft, data);
  const slides = slidesInTask(draft, data);
  const template = data.templates.find((candidate) => candidate.id === draft.templateId);
  const display = taskDisplayOf(
    draft,
    data,
    slides.map((slide) => slide.id),
  );
  return {
    name: draft.name.trim(),
    ...(draft.description.trim() ? { description: draft.description.trim() } : {}),
    reviewer_ids: draft.reviewers,
    split: draft.split === "all" ? "everyone" : draft.split === "even" ? "even" : "chosen",
    ...(draft.split === "per"
      ? {
          pairs: slides.flatMap((slide, index) =>
            whoReviews(draft)
              .filter(
                (id) => draft.reviewers.includes(id) && perSlideOn(draft, slide.id, index, id),
              )
              .map((user_id) => ({ slide_id: slide.id, user_id })),
          ),
        }
      : {}),
    slide_ids: slides.map((slide) => slide.id),
    ...(isDrawn(draft.resultSetId)
      ? { result_sets: [], drawn_slide_ids: slides.map((slide) => slide.id) }
      : {
          result_sets: slides.map((slide) => ({
            slide_id: slide.id,
            result_set_id: pinnedSet(draft, data, slide.id),
          })),
        }),
    ...scopeFields(draft, data),
    blinded: draft.blind,
    ai_hidden_first_read: draft.hide,
    start_mode: draft.start === "guided" ? "guided" : "viewer",
    due_on: draft.due,
    reminder_days: reminderChoices.find((choice) => choice.key === draft.reminders)?.days ?? [],
    study_template_id: draft.templateId,
    study_template_version: template ? Number(template.version.slice(1)) : null,
    decision: decisionSettings(styleOf[draft.decision.kind], draft.decision),
    ...(isAnnotate(draft)
      ? annotateFields(draft, data)
      : {
          add_missed: draft.addMissed !== false,
          ...(display === undefined ? {} : { display }),
        }),
  };
}

function NewTaskFlow({
  owner,
  data,
  scene,
  step,
  modal,
  onNavigate,
  keep = false,
  sentTask,
  prefill,
  onPrefilled,
  copyOf,
  onCopied,
}: NewTaskScreenProps & { data: TaskData; owner: string | undefined }) {
  const { t } = useLingui();

  const flow = useKeptFlow({
    owner,
    id: `new-task:${data.projectId}`,
    count: stepKeys.length,
    draft: keep ? initialDraft(data) : sceneDraft(data, scene),
    at: step === undefined || step === "sent" ? undefined : stepKeys.indexOf(step),
    keep,
    restore: (saved) => restoreDraft(saved, data),
  });
  const { draft, setDraft, forget } = flow;
  const [focus, setFocus] = useState<{ field: string; move: boolean } | null>(() => {
    const field = reveal[scene];
    return field ? { field, move: false } : null;
  });
  const [toast, setToast] = useState<string | null>(null);
  const [sentTaskId, setSentTaskId] = useState<string | null>(null);
  const create = useCreateReviewTask();
  const sendingNow = useRef(false);
  const [sending, setSending] = useState(false);
  const holdSend = (on: boolean) => {
    sendingNow.current = on;
    setSending(on);
  };
  const queryClient = useQueryClient();
  const publishForm = usePublishOpinionForm();
  const invite = useInviteTaskReviewer();
  const renderLink = useLinkRenderer();
  const kept = keep ? stepKeys[flow.kept?.current ?? -1] : undefined;
  const page: PageKey = step ?? kept ?? (keep ? "kind" : sceneStep[scene]);
  const all = issues(draft, data);
  const errors = fieldErrors(draft, data);
  const sent = page === "sent";
  const createdId = sentTaskId ?? sentTask ?? null;
  const createdQuery = useGetReviewTask(createdId ?? "", {
    query: { enabled: sent && keep && createdId !== null },
  });
  const created = okData(createdQuery.data);
  const createdMissing =
    sent &&
    keep &&
    sentTaskId === null &&
    (createdId === null || (createdQuery.data !== undefined && created === undefined));
  const sentCode = created?.code ?? (sentTaskId !== null || !keep ? data.code : null);
  const sentName = created?.name ?? draft.name.trim();

  useEffect(() => {
    if (createdMissing) onNavigate({ step: "kind", task: undefined });
  }, [createdMissing, onNavigate]);

  const original = okData(
    useGetReviewTask(copyOf ?? "", { query: { enabled: copyOf !== undefined } }).data,
  );

  useEffect(() => {
    if (original === undefined || owner === undefined) return;
    const name = t`${original.name} copy`;
    setDraft((current) => duplicatedDraft(current, data, original, name));
    onCopied?.();
  }, [original, owner, data, setDraft, onCopied, t]);

  useEffect(() => {
    if (prefill === undefined || owner === undefined) return;
    setDraft((current) => prefilledDraft(current, data, prefill, owner));
  }, [prefill, owner, data, setDraft]);

  useEffect(() => {
    if (prefill !== undefined && owner !== undefined && prefillApplied(draft, data, prefill)) {
      onPrefilled?.();
    }
  }, [prefill, owner, draft, data, onPrefilled]);

  useEffect(() => {
    if (page === "sent") forget();
  }, [page, forget]);

  useEffect(() => {
    if (page === "sent") return;
    setDraft((current) =>
      current.seen.includes(page) ? current : { ...current, seen: [...current.seen, page] },
    );
  }, [page, setDraft]);

  useEffect(() => {
    if (!focus) return;
    const element = document.getElementById(fieldId(focus.field));
    if (!element) return;
    element.scrollIntoView({ block: "center" });
    if (focus.move) {
      const target = element.matches("input, textarea, button, [tabindex]")
        ? element
        : element.querySelector<HTMLElement>("input, textarea, button, [role='combobox']");
      target?.focus({ preventScroll: true });
    }
    setFocus(null);
  }, [focus]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const go = (to: PageKey, field?: string) => {
    if (field) {
      setDraft((current) => ({ ...current, touched: { ...current.touched, [field]: true } }));
      setFocus({ field, move: true });
    }
    onNavigate({ step: to });
  };

  const update = (change: (current: Draft) => Draft) => setDraft(change);
  const projectHref = `/projects/${data.projectId}`;
  const count = isCount(draft);
  const taskTitle = count
    ? t`New counting task`
    : isAnnotate(draft)
      ? t`New annotate task`
      : t`New review task`;
  const nameOfStep = (key: StepKey) => stepNameFor(draft.kind, key);
  const index = sent ? stepKeys.length : stepKeys.indexOf(page);

  const steps: FlowStep[] = stepKeys.map((key) => {
    const state = stepState(draft, all, key, page);
    const open = all.filter((issue) => issue.step === key).length;
    return {
      label: nameOfStep(key),
      state: state === "current" ? "current" : state,
      why:
        state === "todo"
          ? t`Not reached yet. Finish ${nameOfStep(page === "sent" ? "send" : page)} first, then use Next.`
          : t`Go to ${nameOfStep(key)}${open && draft.seen.includes(key) ? t`. ${plural(open, "thing")} to fix` : ""}`,
    };
  });

  const stepProps = {
    draft,
    data,
    update,
    errors,
    goTo: (to: StepKey) => go(to),
    openModal: (next: TaskModal) => onNavigate({ step: page, modal: next }),
    onTemplate: (template: (typeof data.templates)[number]) => {
      setDraft((current) => ({
        ...applyTemplate(current, template, data),
        touched: { ...current.touched, tplPicked: true },
      }));
      setToast(t`${template.name} filled in what to check, how it runs and the display defaults`);
    },
  };

  const next = () => {
    if (page === "sent") return;
    const own = all.filter((issue) => issue.step === page);
    if (own.length) {
      setDraft((current) => ({
        ...touchStep(current, all, page),
        dispOpen: current.dispOpen || own.some((issue) => issue.field.startsWith("locks.")),
      }));
      setFocus({ field: own[0]?.field ?? "", move: true });
      return;
    }
    const after = stepKeys[stepKeys.indexOf(page) + 1];
    if (after) go(after);
  };

  const send = async () => {
    if (all.length) {
      setDraft((current) => stepKeys.reduce((acc, key) => touchStep(acc, all, key), current));
      return;
    }
    if (sendingNow.current) return;
    holdSend(true);
    const createTask = (formVersion: number | null) =>
      create.mutate(
        {
          projectId: data.projectId,
          data: {
            ...toTaskDraft(draft, data),
            ...(formVersion === null ? {} : { opinion_form_version: formVersion }),
          },
        },
        {
          onSuccess: (response) => {
            if (response.status === 201) {
              void queryClient.invalidateQueries({
                predicate: (query) => String(query.queryKey[0]).startsWith("/api/me/"),
              });
              const taskId = response.data.id;
              setSentTaskId(taskId);
              for (const email of draft.invites) {
                invite.mutate(
                  { taskId, data: { email } },
                  {
                    onError: () =>
                      setToast(t`The invite to ${email} could not be sent. Try again.`),
                  },
                );
              }
            }
            const sentOn =
              response.status === 201 ? response.data.created_at : new Date().toISOString();
            setDraft((current) => ({ ...current, sentAt: shortDate(sentOn) }));
            onNavigate({
              step: "sent",
              task: response.status === 201 ? response.data.id : undefined,
            });
          },
          onError: () => setToast(t`The task could not be created. Try again.`),
          onSettled: () => holdSend(false),
        },
      );
    const joining = joiningPeople(draft.reviewers, data);
    if (joining.length > 0) {
      try {
        for (const person of joining) {
          await setProjectMember(data.projectId, person.id, { role: "reviewer" });
        }
        await queryClient.invalidateQueries({ queryKey: getGetProjectQueryKey(data.projectId) });
      } catch {
        holdSend(false);
        setToast(
          t`The reviewers could not be added to the project, so no task was sent. Try again.`,
        );
        return;
      }
    }
    const own = templateOf(draft, data);
    const questions =
      draft.kind === "review" && own && draft.form === own.preset.form ? own.formQuestions : null;
    if (!questions) {
      createTask(null);
      return;
    }
    publishForm.mutate(
      { projectId: data.projectId, data: { questions } },
      {
        onSuccess: (response) =>
          response.status === 200 ? createTask(response.data.version) : createTask(null),
        onError: () => {
          holdSend(false);
          setToast(t`The template's opinion form could not be published. Try again.`);
        },
      },
    );
  };

  let bar: ReactNode;
  if (sent) {
    bar = (
      <FlowBar
        hint={
          count
            ? t`Settings can change until someone starts to count.`
            : t`Settings can change until the first review starts.`
        }
        next={
          <span className="flex gap-3">
            {renderLink({
              href: `${projectHref}?tab=tasks`,
              className: buttonVariants({}),
              children: t`Back to the project`,
            })}
            {renderLink({
              href: `/team?task=${encodeURIComponent(createdId ?? data.taskId)}`,
              className: buttonVariants({ variant: "primary" }),
              children: t`Track it in Team`,
            })}
          </span>
        }
      />
    );
  } else {
    const last = page === "send";
    const blockers = blockersFor(all, page);
    const listed = blockers.length > 1 || (last && blockers.length > 0);
    const hint = listed
      ? t`${plural(blockers.length, "thing")} to finish first.`
      : blockers[0]
        ? (blockers[0].blockText ?? blockers[0].text)
        : last
          ? count
            ? t`Each person gets one email, and the task shows at the top of their My work.`
            : t`Each reviewer gets one email, and the task shows at the top of their My work.`
          : t`The draft is saved as you go.`;
    const before = stepKeys[index - 1];
    bar = (
      <FlowBar
        blockers={
          listed ? (
            <BeforeYouList
              showSingle
              title={t`Before you can ${last ? "send" : "go on"}`}
              className="rounded-none border-0 bg-transparent p-0"
              blockers={blockers.map((issue) => ({
                id: issue.field,
                text: issue.text,
                goTo: t`Go to`,
                onGoTo: () => go(issue.step, issue.field),
              }))}
            />
          ) : null
        }
        back={
          before ? (
            <Button onClick={() => go(before)}>
              <Trans>Back</Trans>
            </Button>
          ) : (
            renderLink({
              href: `${projectHref}?tab=tasks`,
              className: buttonVariants({}),
              children: t`Cancel`,
            })
          )
        }
        hint={<span className={blockers.length ? "text-fg" : undefined}>{hint}</span>}
        next={
          <Button
            variant="primary"
            aria-disabled={blockers.length > 0}
            busy={last && sending}
            onClick={last ? send : next}
          >
            {last ? <Icon name="mail" /> : null}
            {last ? sendLabel(draft) : t`Next`}
          </Button>
        }
      />
    );
  }

  const reviewerCount = pluralOf(created?.reviewer_count ?? draft.reviewers.length, {
    one: "# reviewer",
    other: "# reviewers",
  });
  const peopleCount = pluralOf(created?.reviewer_count ?? draft.reviewers.length, {
    one: "# person",
    other: "# people",
  });
  const sentTo = count ? peopleCount : reviewerCount;
  const sentOn = draft.sentAt ?? (created ? shortDate(created.created_at) : shortDate(data.today));
  const sentLine = (
    <p className="m-0 flex items-center gap-2 text-body-sm text-fg">
      <Icon name="check" className="text-ok" />
      <span>
        {draft.invites.length
          ? t`Sent to ${sentTo} and ${draft.invites.length} invited on ${sentOn}`
          : t`Sent to ${sentTo} on ${sentOn}`}
      </span>
    </p>
  );

  return (
    <>
      <main className="h-full min-h-0">
        <FlowPage
          data-testid="new-task"
          data-step={page}
          className="h-full"
          renderLink={renderLink}
          crumbStart={<SidebarToggle />}
          crumbs={[
            { label: data.projectName, href: `${projectHref}?tab=slides` },
            { label: t`Review tasks`, href: `${projectHref}?tab=tasks` },
            { label: sent ? (sentCode ?? "") : taskTitle },
          ]}
          title={
            sent ? (
              <>
                <span className="font-mono">{sentCode}</span> · {sentName}
              </>
            ) : (
              taskTitle
            )
          }
          subtitle={sent ? undefined : <span className="font-mono">{data.code}</span>}
          steps={steps}
          current={Math.min(index, stepKeys.length - 1)}
          reached={Math.max(flow.reached, Math.min(index, stepKeys.length - 1))}
          onStepSelect={(chosen) => {
            const key = stepKeys[chosen];
            if (key && draft.seen.includes(key)) go(key);
          }}
          status={sent ? sentLine : undefined}
          bar={bar}
        >
          {page === "kind" ? <KindStep {...stepProps} /> : null}
          {page === "slides" ? <SlidesStep {...stepProps} /> : null}
          {page === "reviewers" ? <ReviewersStep {...stepProps} /> : null}
          {page === "check" ? <CheckStep {...stepProps} /> : null}
          {page === "how" ? <HowStep {...stepProps} /> : null}
          {page === "send" ? <SendStep {...stepProps} /> : null}
          {sent && sentCode !== null ? (
            <SentPanel draft={draft} data={data} code={sentCode} />
          ) : null}
        </FlowPage>
      </main>
      {modal === "addslides" ? (
        <AddSlidesModal
          draft={draft}
          data={data}
          onClose={() => onNavigate({ step: page, modal: undefined })}
          onAdd={(ids) => {
            setDraft((current) => ({
              ...current,
              slideIds: withSlides(current.slideIds, ids, true),
              touched: { ...current.touched, groups: true },
            }));
            onNavigate({ step: page, modal: undefined });
            setToast(t`${plural(ids.length, "slide")} added to the task`);
          }}
        />
      ) : null}
      {modal === "dpreview" ? (
        <PreviewQuestionModal
          draft={draft}
          data={data}
          onClose={() => onNavigate({ step: page, modal: undefined })}
        />
      ) : null}
      {toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center">
          <Toast>{toast}</Toast>
        </div>
      ) : null}
    </>
  );
}
