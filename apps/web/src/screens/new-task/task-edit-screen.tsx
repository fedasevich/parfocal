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
} from "@parfocal/api-client";
import { Button, buttonVariants } from "@parfocal/ui/components/button";
import { FlowBar, FlowPage, type FlowStep } from "@parfocal/ui/components/flow-page";
import { Input } from "@parfocal/ui/components/input";
import { SkeletonZone } from "@parfocal/ui/components/skeleton-layouts";
import { Textarea } from "@parfocal/ui/components/textarea";
import { Zone } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { SidebarToggle } from "../../shell/sidebar-toggle.tsx";
import { FlowQueryState } from "../flow-query-state.tsx";
import { okData } from "../placeholder.tsx";
import { AddSlidesModal } from "./modals.tsx";
import { initialDraft, plural, type TaskData } from "./model.ts";
import { CheckRow, RowText } from "./parts.tsx";
import { drawnSource, isDrawn } from "./result-sets.ts";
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
  const keptReviewers = reviewersOf(task);
  const [page, setPage] = useState<EditPage>("details");
  const [name, setName] = useState(task.name);
  const [due, setDue] = useState(task.due_on ?? "");
  const [description, setDescription] = useState(task.description ?? "");
  const [added, setAdded] = useState<string[]>([]);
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
    slideIds: [...current, ...added],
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
  ];
  const changes = [
    trimmed !== task.name ? "name" : null,
    due !== (task.due_on ?? "") ? "due" : null,
    description.trim() !== (task.description ?? "") ? "description" : null,
    added.length ? "slides" : null,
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
    state: at === index ? "current" : at < index ? "done" : "todo",
    why: t`Go to ${label}`,
  }));
  const last = page === "reviewers";
  const projectHref = `/projects/${task.project_id}?tab=tasks`;
  const before = pages[index - 1];
  const after = pages[index + 1];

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
                  (last
                    ? changes.length
                      ? t`Reviewers who started stay, and nobody can be left without slides.`
                      : t`Nothing changed yet.`
                    : t`Slides and reviewers are added or removed, never rewritten.`)}
              </span>
            }
            next={
              <Button
                variant="primary"
                aria-disabled={blockers.length > 0 || (last && changes.length === 0)}
                busy={saving}
                data-testid="task-edit-save"
                onClick={() => {
                  if (blockers.length > 0) {
                    setPage(blockers[0]?.id === "name" ? "details" : "reviewers");
                    return;
                  }
                  if (after) setPage(after);
                  else if (changes.length > 0) void save();
                }}
              >
                {last ? t`Save changes` : t`Next`}
              </Button>
            }
          />
        }
      >
        {page === "details" ? (
          <Zone title={t`Details`}>
            <div className="grid gap-1.5 text-body-sm">
              <span className="font-medium text-fg">
                <Trans>Task name</Trans>
              </span>
              <Input
                aria-label={t`Task name`}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5 text-body-sm">
              <span className="font-medium text-fg">
                <Trans>Due date</Trans>
              </span>
              <Input
                type="date"
                aria-label={t`Due date`}
                value={due}
                onChange={(event) => setDue(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5 text-body-sm">
              <span className="font-medium text-fg">
                <Trans>Description</Trans>
              </span>
              <Textarea
                aria-label={t`Description`}
                value={description}
                maxLength={2000}
                rows={4}
                placeholder={t`What the reviewer should know and look for. Optional.`}
                onChange={(event) => setDescription(event.target.value)}
              />
              <small className="text-caption text-fg-faint">
                {t`${description.length} of 2000`}
              </small>
            </div>
          </Zone>
        ) : null}
        {page === "slides" ? (
          <Zone title={t`Slides`}>
            <p className="m-0 text-body-sm text-fg-dim">
              <Trans>
                {plural(current.length, "slide")} are in the task and stay. Added slides go to every
                reviewer.
              </Trans>
            </p>
            <div className="grid gap-1" data-testid="task-edit-slides">
              {current.map((id) => (
                <span key={id} className="text-body-sm text-fg">
                  {slideName(id)}
                </span>
              ))}
              {added.map((id) => (
                <span key={id} className="flex items-center gap-2 text-body-sm text-accent">
                  {slideName(id)}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t`Take ${slideName(id)} out again`}
                    onClick={() => setAdded((now) => now.filter((item) => item !== id))}
                  >
                    <Trans>Remove</Trans>
                  </Button>
                </span>
              ))}
            </div>
            <div>
              <Button onClick={() => setAdding(true)}>
                <Trans>Add slides</Trans>
              </Button>
            </div>
          </Zone>
        ) : null}
        {page === "reviewers" ? (
          <Zone title={t`Reviewers`}>
            <div className="grid gap-0.5">
              {data.people.map((person) => (
                <CheckRow
                  key={person.id}
                  label={person.name}
                  checked={reviewers.includes(person.id)}
                  onChange={(checked) =>
                    setReviewers((now) =>
                      checked ? [...now, person.id] : now.filter((id) => id !== person.id),
                    )
                  }
                >
                  <RowText title={person.name} sub={person.title} />
                </CheckRow>
              ))}
              {reviewers
                .filter((id) => personOf(id) === undefined)
                .map((id) => (
                  <span key={id} className="text-body-sm text-fg-dim">
                    {id}
                  </span>
                ))}
            </div>
          </Zone>
        ) : null}
      </FlowPage>
      {adding ? (
        <AddSlidesModal
          draft={draft}
          data={data}
          onClose={() => setAdding(false)}
          onAdd={(ids) => {
            setAdded((now) => [...new Set([...now, ...ids])]);
            setAdding(false);
          }}
        />
      ) : null}
    </>
  );
}
