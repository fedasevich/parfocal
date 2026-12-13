import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetReviewTaskQueryKey,
  getGetTaskEvaluationQueryKey,
  getListReviewTasksQueryKey,
  type ReviewTaskDetail,
  type TaskChange,
  useAddTaskReviewer,
  useAddTaskSlides,
  useChangeReviewTask,
  useGetReviewTask,
  useGetReviewTaskStates,
  useRemoveTaskReviewer,
  useRemoveTaskSlide,
  useReorderTaskSlides,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Breadcrumbs } from "@parfocal/ui/components/flow-page";
import { Icon } from "@parfocal/ui/components/icon";
import { Input } from "@parfocal/ui/components/input";
import { SkeletonZone } from "@parfocal/ui/components/skeleton-layouts";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { Textarea } from "@parfocal/ui/components/textarea";
import { TokenField } from "@parfocal/ui/components/token-field";
import { Zone } from "@parfocal/ui/components/zone";
import { cn } from "@parfocal/ui/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { SidebarToggle } from "../../shell/sidebar-toggle.tsx";
import { FlowQueryState } from "../flow-query-state.tsx";
import { okData } from "../placeholder.tsx";
import { recountText } from "../project/task-settings-model.ts";
import { decisionSettings } from "../review/decision-style.ts";
import { checkPresetOf } from "./annotate-draft.ts";
import { AddSlidesModal } from "./modals.tsx";
import {
  type AnnotatePresetKey,
  type DecisionKindKey,
  defaultAnnotatePreset,
  initialDraft,
  plural,
  type TaskData,
} from "./model.ts";
import { FieldNote, RowText, SlideThumb } from "./parts.tsx";
import { drawnSource, isDrawn } from "./result-sets.ts";
import { personItems } from "./reviewers-step.tsx";
import { SlideOrderList } from "./slide-order-list.tsx";
import { styleOf } from "./steps.tsx";
import { RulesTab, useRules } from "./task-edit-rules.tsx";
import { styleKeyOf, TypeTab, typeLockOf } from "./task-edit-type.tsx";
import { useTaskData } from "./use-task-data.ts";

const pages = ["details", "slides", "reviewers", "rules", "type"] as const;
type EditPage = (typeof pages)[number];

export function TaskEditScreen({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const detail = okData(useGetReviewTask(taskId).data);
  if (!detail) {
    return (
      <FlowQueryState label={t`the task`} pending steps={3}>
        <SkeletonZone fields={2} />
      </FlowQueryState>
    );
  }
  return <TaskEditLoaded task={detail} />;
}

function TaskEditLoaded({ task }: { task: ReviewTaskDetail }) {
  const { t } = useLingui();
  const { data, pending } = useTaskData(task.project_id);
  const [round, setRound] = useState(0);
  if (!data) {
    return (
      <FlowQueryState label={t`the task`} pending={pending} steps={3}>
        <SkeletonZone fields={2} />
        <SkeletonZone fields={3} />
      </FlowQueryState>
    );
  }
  return (
    <TaskEditFlow key={round} task={task} data={data} onDiscard={() => setRound((n) => n + 1)} />
  );
}

const reviewersOf = (task: ReviewTaskDetail) => [
  ...new Set(task.slides.flatMap((slide) => slide.reviewer_ids)),
];

function EditSection({
  id,
  title,
  children,
}: {
  id: EditPage;
  title: string;
  children: ReactNode;
}) {
  const heading = `task-edit-${id}-title`;
  return (
    <section id={`task-edit-${id}`} aria-labelledby={heading} className="grid scroll-mt-4 gap-3">
      <h2 id={heading} className="m-0 text-title-sm font-semibold text-fg">
        {title}
      </h2>
      <div className="grid gap-(--space-zone)">{children}</div>
    </section>
  );
}

function TaskEditFlow({
  task,
  data,
  onDiscard,
}: {
  task: ReviewTaskDetail;
  data: TaskData;
  onDiscard: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const change = useChangeReviewTask();
  const addSlides = useAddTaskSlides();
  const addReviewer = useAddTaskReviewer();
  const removeReviewer = useRemoveTaskReviewer();
  const removeSlide = useRemoveTaskSlide();
  const reorderSlides = useReorderTaskSlides();
  const keptReviewers = reviewersOf(task);
  const [active, setActive] = useState<EditPage>("details");
  const leaving = useRef(false);
  const [name, setName] = useState(task.name);
  const [due, setDue] = useState(task.due_on ?? "");
  const [description, setDescription] = useState(task.description ?? "");
  const [added, setAdded] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  const [reviewers, setReviewers] = useState<string[]>(keptReviewers);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [kind, setKind] = useState(task.kind);
  const [preset, setPreset] = useState<AnnotatePresetKey>(defaultAnnotatePreset);
  const [style, setStyle] = useState<DecisionKindKey>(styleKeyOf(task.decision.style));
  const rules = useRules(task);
  const states = okData(useGetReviewTaskStates(task.id).data);
  const lock = typeLockOf(task, states);
  const typeChanged = kind !== task.kind;
  const [failure, setFailure] = useState<string | null>(null);

  const firstSet = task.slides[0]?.result_set_id ?? null;
  const group = data.resultSets.find((set) =>
    Object.values(set.slideSets).includes(firstSet ?? ""),
  );
  const resultSetId = firstSet === null ? drawnSource : (group?.id ?? data.defaults.resultSetId);
  const current = task.slides.map((slide) => slide.slide_id);
  const natural = [...current.filter((id) => !removed.includes(id)), ...added];
  const listed = [...natural].sort((a, b) => {
    const rank = (id: string) => {
      const found = order.indexOf(id);
      return found === -1 ? Number.MAX_SAFE_INTEGER : found;
    };
    return rank(a) - rank(b);
  });
  const reordered = listed.some((id, index) => id !== natural[index]);
  const draft = {
    ...initialDraft(data),
    name: task.name,
    slideIds: natural,
    resultSetId,
  };
  const slideName = (id: string) => data.slides.find((slide) => slide.id === id)?.name ?? id;

  const trimmed = name.trim();
  const blockers = [
    ...(trimmed === "" ? [{ id: "name", text: t`Give the task a name`, goTo: t`Go to` }] : []),
    ...(reviewers.length === 0
      ? [{ id: "reviewers", text: t`Keep at least one reviewer`, goTo: t`Go to` }]
      : []),
    ...(current.length - removed.length + added.length === 0
      ? [{ id: "slides", text: t`Keep at least one slide`, goTo: t`Go to` }]
      : []),
  ];
  const changes = [
    trimmed !== task.name ? "name" : null,
    due !== (task.due_on ?? "") ? "due" : null,
    description.trim() !== (task.description ?? "") ? "description" : null,
    added.length || removed.length || reordered ? "slides" : null,
    reviewers.some((id) => !keptReviewers.includes(id)) ||
    keptReviewers.some((id) => !reviewers.includes(id))
      ? "reviewers"
      : null,
    !typeChanged && rules.rangeDirty ? "countsAs" : null,
    !typeChanged && rules.overlapDirty ? "overlap" : null,
    !typeChanged && rules.blindFirstDirty ? "blindFirst" : null,
    typeChanged ? "type" : null,
  ].filter((item) => item !== null);
  const needsConfirm = typeChanged || rules.rangeDirty;
  const dirty = changes.length > 0;
  useBlocker({
    enableBeforeUnload: () => dirty && !leaving.current,
    shouldBlockFn: () => {
      if (!dirty || leaving.current) return false;
      return !window.confirm(t`Leave without saving? Your changes to this task will be lost.`);
    },
  });

  const save = async () => {
    setSaving(true);
    setFailure(null);
    try {
      if (added.length) {
        await addSlides.mutateAsync({
          taskId: task.id,
          data: isDrawn(resultSetId)
            ? { slide_ids: added, drawn_slide_ids: added }
            : {
                slide_ids: added,
                result_sets: added.map((slide) => ({
                  slide_id: slide,
                  result_set_id: group?.slideSets[slide] ?? resultSetId,
                })),
              },
        });
      }
      for (const id of reviewers.filter((who) => !keptReviewers.includes(who))) {
        await addReviewer.mutateAsync({ taskId: task.id, data: { user_id: id } });
      }
      for (const id of keptReviewers.filter((who) => !reviewers.includes(who))) {
        await removeReviewer.mutateAsync({ taskId: task.id, userId: id });
      }
      for (const id of removed) {
        await removeSlide.mutateAsync({ taskId: task.id, slideId: id });
      }
      if (reordered) {
        await reorderSlides.mutateAsync({ taskId: task.id, data: { slide_ids: listed } });
      }
      const details: TaskChange = {
        ...(trimmed !== task.name ? { name: trimmed } : {}),
        ...(due !== (task.due_on ?? "") ? { due_on: due === "" ? null : due } : {}),
        ...(description.trim() !== (task.description ?? "")
          ? { description: description.trim() === "" ? null : description.trim() }
          : {}),
      };
      const ruleChanges: TaskChange = typeChanged
        ? {}
        : {
            ...(rules.rangeDirty
              ? { decision: decisionSettings(rules.kind, rules.range, rules.question) }
              : {}),
            ...(rules.overlapDirty ? { outline_overlap: rules.overlap } : {}),
            ...(rules.blindFirstDirty ? { blind_first: rules.blindFirst } : {}),
          };
      const patch = { ...details, ...ruleChanges };
      if (Object.keys(patch).length > 0) {
        await change.mutateAsync({ taskId: task.id, data: patch });
      }
      if (typeChanged) {
        await change.mutateAsync({
          taskId: task.id,
          data: {
            kind,
            decision: decisionSettings(styleOf[style], { agreeFrom: 4, disagreeTo: 2 }),
            ...(kind === "annotate" ? { preset: checkPresetOf[preset] } : {}),
          },
        });
      }
    } catch (error) {
      setFailure(
        error instanceof Error
          ? error.message
          : typeof error === "object" && error !== null && "title" in error
            ? String(error.title)
            : t`The changes were not saved.`,
      );
      setSaving(false);
      void queryClient.invalidateQueries({ queryKey: getGetReviewTaskQueryKey(task.id) });
      return;
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetReviewTaskQueryKey(task.id) }),
      queryClient.invalidateQueries({ queryKey: getGetTaskEvaluationQueryKey(task.id) }),
      queryClient.invalidateQueries({ queryKey: getListReviewTasksQueryKey(task.project_id) }),
      queryClient.invalidateQueries({
        predicate: (query) => String(query.queryKey[0]).startsWith("/api/me/"),
      }),
    ]);
    leaving.current = true;
    void navigate({
      to: "/projects/$projectId",
      params: { projectId: task.project_id },
      search: { tab: "tasks" },
    });
  };

  const projectHref = `/projects/${task.project_id}?tab=tasks`;
  const decisionsOf = (id: string) =>
    task.slides.find((slide) => slide.slide_id === id)?.decision_count ?? 0;
  const remaining = current.filter((id) => !removed.includes(id));
  const blockerTarget = (id: string | undefined): EditPage =>
    id === "name" ? "details" : id === "slides" ? "slides" : "reviewers";
  const labels: Record<string, string> = {
    name: t`name`,
    due: t`due date`,
    description: t`description`,
    slides: t`slides`,
    reviewers: t`reviewers`,
    countsAs: t`counts as`,
    overlap: t`outline overlap`,
    blindFirst: t`blind first`,
    type: t`task type`,
  };
  const changeKeys = [...new Set(changes)];
  const summary = changeKeys.length
    ? t`${plural(changeKeys.length, "change")}: ${changeKeys.map((key) => labels[key]).join(", ")}`
    : "";
  const sections: Record<EditPage, string> = {
    details: t`Details`,
    slides: t`Slides`,
    reviewers: t`Reviewers`,
    rules: t`Rules`,
    type: t`Task type`,
  };
  const goTo = (target: EditPage) =>
    document
      .getElementById(`task-edit-${target}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <>
      <div
        data-testid="task-edit"
        className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] bg-surf-page text-fg"
      >
        <div
          className="min-h-0 overflow-auto"
          onScroll={(event) => {
            const top = event.currentTarget.getBoundingClientRect().top;
            const reached = pages.filter(
              (key) =>
                (document.getElementById(`task-edit-${key}`)?.getBoundingClientRect().top ?? 0) -
                  top <=
                120,
            );
            setActive(reached[reached.length - 1] ?? "details");
          }}
        >
          <div className="mx-auto grid w-full max-w-240 gap-6 px-9 pt-4 pb-10 lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-x-12">
            <header className="grid gap-1 lg:col-span-2">
              <Breadcrumbs
                start={<SidebarToggle />}
                trailingSeparator
                items={[
                  { label: data.projectName, href: `/projects/${task.project_id}?tab=slides` },
                  { label: t`Review tasks`, href: projectHref },
                  { label: t`Edit ${task.code}` },
                ]}
              />
              <h1 className="m-0 text-page-title leading-[1.25] font-semibold">{task.name}</h1>
            </header>
            <nav aria-label={t`Sections`} className="hidden lg:block">
              <ul className="sticky top-4 m-0 grid list-none gap-0.5 p-0">
                {pages.map((key) => (
                  <li key={key}>
                    <button
                      type="button"
                      aria-current={active === key ? "location" : undefined}
                      className={cn(
                        "min-h-8 w-full cursor-pointer rounded-sm border-0 bg-transparent px-2.5 text-left text-body-sm text-fg-dim hover:text-fg focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent",
                        active === key && "bg-chrome-3 font-semibold text-fg",
                      )}
                      onClick={() => goTo(key)}
                    >
                      {sections[key]}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="grid min-w-0 gap-10">
              <EditSection id="details" title={sections.details}>
                <Zone title={t`Task name`}>
                  <Input
                    aria-label={t`Task name`}
                    value={name}
                    maxLength={80}
                    aria-invalid={trimmed === "" ? true : undefined}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <FieldNote count={t`${name.length} of 80`} />
                </Zone>
                <Zone title={t`Due date`}>
                  <Input
                    type="date"
                    aria-label={t`Due date`}
                    value={due}
                    onChange={(event) => setDue(event.target.value)}
                  />
                </Zone>
                <Zone title={t`Description`}>
                  <Textarea
                    aria-label={t`Description`}
                    value={description}
                    maxLength={2000}
                    rows={4}
                    placeholder={t`What the reviewer should know and look for. Optional.`}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                  <FieldNote
                    help={t`Reviewers read this on their task card and at the top of the review.`}
                    count={t`${description.length} of 2000`}
                  />
                </Zone>
              </EditSection>
              <EditSection id="slides" title={sections.slides}>
                <Zone
                  sub={t`${plural(remaining.length + added.length, "slide")} in the task. Added slides go to every reviewer.`}
                >
                  <SlideOrderList
                    ids={listed}
                    name={slideName}
                    onReorder={setOrder}
                    testId="task-edit-slides"
                    rowTestId="task-edit-slide"
                    renderRow={(id) => {
                      const isNew = added.includes(id);
                      const decisions = isNew ? 0 : decisionsOf(id);
                      return (
                        <>
                          <span className="flex min-w-0 items-center gap-2.5">
                            <SlideThumb slideId={id} file={slideName(id)} />
                            <RowText
                              title={slideName(id)}
                              sub={isNew ? t`Added, not saved yet` : undefined}
                            />
                          </span>
                          {decisions > 0 ? (
                            <span className="text-body-sm text-fg-dim">
                              <Trans>Has decisions, so it stays in the task</Trans>
                            </span>
                          ) : (
                            <span />
                          )}
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t`Remove ${slideName(id)}`}
                            disabled={decisions > 0}
                            onClick={() =>
                              isNew
                                ? setAdded((now) => now.filter((item) => item !== id))
                                : setRemoved((now) => [...now, id])
                            }
                          >
                            <Icon name="close" />
                          </Button>
                        </>
                      );
                    }}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setAdding(true)}>
                      <Icon name="slides" />
                      <Trans>Add slides</Trans>
                    </Button>
                    {removed.length ? (
                      <Button size="sm" variant="ghost" onClick={() => setRemoved([])}>
                        <Trans>Undo removals</Trans>
                      </Button>
                    ) : null}
                  </div>
                </Zone>
              </EditSection>
              <EditSection id="reviewers" title={sections.reviewers}>
                <Zone
                  title={t`Who reviews`}
                  end={
                    <span className="text-body-sm text-fg-dim">
                      <Trans>{reviewers.length} picked</Trans>
                    </span>
                  }
                >
                  <TokenField
                    label={t`Who reviews`}
                    items={personItems(draft, data)}
                    picked={reviewers}
                    invalid={reviewers.length === 0}
                    onPickedChange={setReviewers}
                  />
                  <FieldNote
                    error={reviewers.length === 0 ? t`Keep at least one reviewer` : undefined}
                    help={t`Reviewers who started stay, and nobody can be left without slides.`}
                  />
                </Zone>
              </EditSection>
              <EditSection id="rules" title={sections.rules}>
                <RulesTab task={task} rules={rules} resetting={typeChanged} />
              </EditSection>
              <EditSection id="type" title={sections.type}>
                <TypeTab
                  task={task}
                  lock={lock}
                  kind={kind}
                  setKind={setKind}
                  preset={preset}
                  setPreset={setPreset}
                  style={style}
                  setStyle={setStyle}
                />
              </EditSection>
            </div>
          </div>
        </div>
        <div className="border-t border-line bg-surf-panel">
          <div className="mx-auto flex w-full max-w-240 items-center gap-3 px-9 py-3">
            <span
              role="status"
              className={cn(
                "min-w-0 flex-1 text-body-sm",
                failure ? "text-destructive" : "text-fg-dim",
              )}
            >
              {failure ?? blockers[0]?.text ?? summary}
            </span>
            {changes.length > 0 ? (
              <Button onClick={onDiscard} disabled={saving}>
                <Trans>Discard</Trans>
              </Button>
            ) : null}
            <Button
              variant="primary"
              aria-disabled={blockers.length > 0 || changes.length === 0}
              busy={saving}
              data-testid="task-edit-save"
              onClick={() => {
                if (blockers.length > 0) {
                  goTo(blockerTarget(blockers[0]?.id));
                  return;
                }
                if (changes.length === 0) return;
                if (needsConfirm) setConfirming(true);
                else void save();
              }}
            >
              <Trans>Save changes</Trans>
            </Button>
          </div>
        </div>
      </div>
      <SmallModal
        open={confirming}
        onOpenChange={(next) => {
          if (!next) setConfirming(false);
        }}
        title={
          typeChanged ? t`Change the type of ${task.code}?` : t`Change Counts as on ${task.code}?`
        }
        width={480}
        hint={t`Written to the audit log and the task's log with your name.`}
        primaryLabel={t`Save changes`}
        primaryBusy={saving}
        onPrimary={() => {
          setConfirming(false);
          void save();
        }}
      >
        {typeChanged ? (
          <p data-testid="type-warning" className="m-0 text-body text-fg">
            {kind === "annotate"
              ? t`This task becomes an annotate task. The rules tied to the type reset: the scope becomes the whole slide, Counts as and the outline overlap go back to their defaults, and the check options come from the preset you picked.`
              : t`This task becomes a review task. The rules tied to the type reset: the check options and blind first are removed, and Counts as and the outline overlap go back to their defaults.`}
          </p>
        ) : (
          <>
            <p data-testid="recount" className="m-0 text-body font-semibold text-fg">
              {recountText(rules.recount)}
            </p>
            <p className="m-0 text-body-sm leading-[1.45] text-fg-dim">
              <Trans>
                Every stored decision is counted again from the raw answers. The report's Methods
                block says that Counts as changed, who changed it and when.
              </Trans>
            </p>
          </>
        )}
      </SmallModal>
      {adding ? (
        <AddSlidesModal
          draft={draft}
          data={data}
          onClose={() => setAdding(false)}
          onAdd={(ids) => {
            setRemoved((now) => now.filter((id) => !ids.includes(id)));
            setAdded((now) => [...new Set([...now, ...ids.filter((id) => !current.includes(id))])]);
            setAdding(false);
          }}
        />
      ) : null}
    </>
  );
}
