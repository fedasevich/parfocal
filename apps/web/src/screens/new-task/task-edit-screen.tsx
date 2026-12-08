import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetReviewTaskQueryKey,
  getListReviewTasksQueryKey,
  type ReviewTaskDetail,
  useAddTaskReviewer,
  useAddTaskSlides,
  useChangeReviewTask,
  useGetReviewTask,
  useRemoveTaskReviewer,
  useRemoveTaskSlide,
} from "@parfocal/api-client";
import { Button, buttonVariants } from "@parfocal/ui/components/button";
import { FlowBar, FlowPage, type FlowStep } from "@parfocal/ui/components/flow-page";
import { Icon } from "@parfocal/ui/components/icon";
import { Input } from "@parfocal/ui/components/input";
import { SkeletonZone } from "@parfocal/ui/components/skeleton-layouts";
import { Textarea } from "@parfocal/ui/components/textarea";
import { TokenField } from "@parfocal/ui/components/token-field";
import { Zone } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { SidebarToggle } from "../../shell/sidebar-toggle.tsx";
import { FlowQueryState } from "../flow-query-state.tsx";
import { okData } from "../placeholder.tsx";
import { AddSlidesModal } from "./modals.tsx";
import { initialDraft, plural, type TaskData } from "./model.ts";
import { FieldNote, RowText, SlideThumb } from "./parts.tsx";
import { drawnSource, isDrawn } from "./result-sets.ts";
import { personItems } from "./reviewers-step.tsx";
import { useTaskData } from "./use-task-data.ts";

const pages = ["details", "slides", "reviewers"] as const;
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
  if (!data) {
    return (
      <FlowQueryState label={t`the task`} pending={pending} steps={3}>
        <SkeletonZone fields={2} />
        <SkeletonZone fields={3} />
      </FlowQueryState>
    );
  }
  return <TaskEditFlow task={task} data={data} />;
}

const reviewersOf = (task: ReviewTaskDetail) => [
  ...new Set(task.slides.flatMap((slide) => slide.reviewer_ids)),
];

function TaskEditFlow({ task, data }: { task: ReviewTaskDetail; data: TaskData }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const change = useChangeReviewTask();
  const addSlides = useAddTaskSlides();
  const addReviewer = useAddTaskReviewer();
  const removeReviewer = useRemoveTaskReviewer();
  const removeSlide = useRemoveTaskSlide();
  const keptReviewers = reviewersOf(task);
  const [page, setPage] = useState<EditPage>("details");
  const [name, setName] = useState(task.name);
  const [due, setDue] = useState(task.due_on ?? "");
  const [description, setDescription] = useState(task.description ?? "");
  const [added, setAdded] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [reviewers, setReviewers] = useState<string[]>(keptReviewers);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const firstSet = task.slides[0]?.result_set_id ?? null;
  const group = data.resultSets.find((set) =>
    Object.values(set.slideSets).includes(firstSet ?? ""),
  );
  const resultSetId = firstSet === null ? drawnSource : (group?.id ?? data.defaults.resultSetId);
  const current = task.slides.map((slide) => slide.slide_id);
  const draft = {
    ...initialDraft(data),
    name: task.name,
    slideIds: [...current.filter((id) => !removed.includes(id)), ...added],
    resultSetId,
  };
  const slideName = (id: string) => data.slides.find((slide) => slide.id === id)?.name ?? id;
  const personOf = (id: string) => data.people.find((person) => person.id === id);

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
    added.length ? "slides" : null,
    removed.length ? "slidesRemoved" : null,
    reviewers.some((id) => !keptReviewers.includes(id)) ? "added" : null,
    keptReviewers.some((id) => !reviewers.includes(id)) ? "removed" : null,
  ].filter((item) => item !== null);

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
      if (
        trimmed !== task.name ||
        due !== (task.due_on ?? "") ||
        description.trim() !== (task.description ?? "")
      ) {
        await change.mutateAsync({
          taskId: task.id,
          data: {
            name: trimmed,
            due_on: due === "" ? null : due,
            description: description.trim() === "" ? null : description.trim(),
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
      queryClient.invalidateQueries({ queryKey: getListReviewTasksQueryKey(task.project_id) }),
      queryClient.invalidateQueries({
        predicate: (query) => String(query.queryKey[0]).startsWith("/api/me/"),
      }),
    ]);
    void navigate({
      to: "/projects/$projectId",
      params: { projectId: task.project_id },
      search: { tab: "tasks" },
    });
  };

  const index = pages.indexOf(page);
  const steps: FlowStep[] = [t`Details`, t`Slides`, t`Reviewers`].map((label, at) => ({
    label,
    state: at === index ? "current" : "done",
    why: t`Go to ${label}`,
  }));
  const projectHref = `/projects/${task.project_id}?tab=tasks`;
  const before = pages[index - 1];
  const after = pages[index + 1];
  const decisionsOf = (id: string) =>
    task.slides.find((slide) => slide.slide_id === id)?.decision_count ?? 0;
  const remaining = current.filter((id) => !removed.includes(id));
  const blockerTarget = (id: string | undefined): EditPage =>
    id === "name" ? "details" : id === "slides" ? "slides" : "reviewers";

  return (
    <>
      <FlowPage
        data-testid="task-edit"
        data-step={page}
        className="h-full"
        crumbStart={<SidebarToggle />}
        crumbs={[
          { label: data.projectName, href: `/projects/${task.project_id}?tab=slides` },
          { label: t`Review tasks`, href: projectHref },
          { label: task.code },
        ]}
        title={t`Edit ${task.code}`}
        subtitle={<span className="font-mono">{task.code}</span>}
        steps={steps}
        current={index}
        reached={pages.length - 1}
        onStepSelect={(chosen) => {
          const key = pages[chosen];
          if (key) setPage(key);
        }}
        bar={
          <FlowBar
            blockers={null}
            back={
              before ? (
                <Button onClick={() => setPage(before)}>
                  <Trans>Back</Trans>
                </Button>
              ) : (
                <a href={projectHref} className={buttonVariants({})}>
                  <Trans>Cancel</Trans>
                </a>
              )
            }
            hint={
              <span className={failure ? "text-destructive" : undefined}>
                {failure ??
                  blockers[0]?.text ??
                  (changes.length
                    ? t`Reviewers who started stay, and slides with decisions stay.`
                    : t`Nothing changed yet.`)}
              </span>
            }
            next={
              <span className="flex gap-3">
                {after ? (
                  <Button onClick={() => setPage(after)}>
                    <Trans>Next</Trans>
                  </Button>
                ) : null}
                <Button
                  variant="primary"
                  aria-disabled={blockers.length > 0 || changes.length === 0}
                  busy={saving}
                  data-testid="task-edit-save"
                  onClick={() => {
                    if (blockers.length > 0) {
                      setPage(blockerTarget(blockers[0]?.id));
                      return;
                    }
                    if (changes.length > 0) void save();
                  }}
                >
                  <Trans>Save</Trans>
                </Button>
              </span>
            }
          />
        }
      >
        {page === "details" ? (
          <>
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
          </>
        ) : null}
        {page === "slides" ? (
          <Zone
            title={t`Slides`}
            sub={t`${plural(remaining.length + added.length, "slide")} in the task. Added slides go to every reviewer.`}
          >
            <div className="grid gap-0.5" data-testid="task-edit-slides">
              {[...remaining, ...added].map((id) => {
                const isNew = added.includes(id);
                const decisions = isNew ? 0 : decisionsOf(id);
                return (
                  <div
                    key={id}
                    data-testid="task-edit-slide"
                    className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3"
                  >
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
                  </div>
                );
              })}
            </div>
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
        ) : null}
        {page === "reviewers" ? (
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
        ) : null}
      </FlowPage>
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
