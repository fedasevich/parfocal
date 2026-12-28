import { plural as plurals, t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetReviewTaskActivityQueryKey,
  getGetReviewTaskQueryKey,
  getListReviewTasksQueryKey,
  getListTeamWorkloadQueryKey,
  type ListedTaskStates,
  nudgeReviewer,
  type Project,
  type ReviewTask,
  type TeamWorkload,
  useGetMe,
  useListProjectResultSets,
  useListReviewTaskStates,
  useListTeamWorkload,
  useRestoreReviewTask,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { FilterChip as FilterPicker } from "@parfocal/ui/components/filter-chip";
import { Icon } from "@parfocal/ui/components/icon";
import { Person } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { SearchField } from "@parfocal/ui/components/search-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { Skeleton } from "@parfocal/ui/components/skeleton";
import { SkeletonTableRows } from "@parfocal/ui/components/skeleton-layouts";
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import { FilterChip, StatusTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { now } from "../../clock.ts";
import type { ProjectSearch } from "../../search/route-searches.ts";
import { useCanStartTask } from "../../viewer/start-task-with-slide.tsx";
import { startingModeOf } from "../../viewer/viewer-mode.ts";
import { andJoin, formatDue, plural, relativeTime } from "../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { behindRows, nudgeMessage } from "../team/team-text.ts";
import { resultSetName } from "../viewer/result-set-name.ts";
import { DeleteTaskModal } from "./delete-task-modal.tsx";
import { reviewerProgress, taskStatus } from "./model.ts";
import { usePeople } from "./people.ts";
import { TaskDetailsDrawer } from "./task-details-drawer.tsx";
import {
  type TaskChanged,
  type TaskDue,
  type TaskListFilters,
  type TaskLookup,
  type TaskSort,
  taskFilterChoices,
  taskListView,
  taskSorts,
  taskStatusByKey,
  taskStatusKeys,
} from "./task-list-view.ts";
import { TaskRowMenu } from "./task-row-menu.tsx";

const dueText = (iso: string | null) => (iso ? formatDue(iso) : t`No due date`);

const headCell = "px-4 py-(--density-head-y)";

export function TasksTab({
  project,
  tasks,
  loading = false,
  toast,
}: {
  project: Project;
  tasks: ReviewTask[];
  loading?: boolean;
  toast: (message: ReactNode) => void;
}) {
  const { t } = useLingui();
  const [detailsOf, setDetailsOf] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ReviewTask | null>(null);
  const mayStart = useCanStartTask(project.id, false);
  const team = okData(useListTeamWorkload().data);
  const detailed = tasks.find((task) => task.id === detailsOf);
  const people = usePeople();
  const me = okData(useGetMe().data);
  const navigate = useNavigate();
  const search: Partial<ProjectSearch> =
    useSearch({ from: "/projects/$projectId/", shouldThrow: false }) ?? {};
  const [query, setQuery] = useState(search.taskq ?? "");
  const keep = (patch: Partial<ProjectSearch>) =>
    void navigate({
      to: "/projects/$projectId",
      params: { projectId: project.id },
      search: { ...search, tab: "tasks", ...patch },
      replace: true,
      resetScroll: false,
    });
  const statesQuery = useListReviewTaskStates(project.id, { query: { staleTime: 0 } });
  const statesOf = new Map(okData(statesQuery.data)?.map((states) => [states.task_id, states]));
  const reading = (task: ReviewTask) => statesQuery.isFetching && !statesOf.has(task.id);
  const looks: TaskLookup = new Map(
    tasks.map((task) => {
      const data = statesOf.get(task.id);
      const progress = reviewerProgress(data, me?.user_id, task.kind);
      const counted = progress.filter((row) => row.counted);
      const status = reading(task)
        ? ""
        : taskStatus(data, progress, task.kind, task.count?.started).label;
      const mine = progress.find((row) => row.userId === me?.user_id);
      return [
        task.id,
        {
          status,
          people: progress.map((row) => ({
            id: row.userId,
            name: people.byId(row.userId).name,
          })),
          done: counted.reduce((sum, row) => sum + row.done, 0),
          total: counted.reduce((sum, row) => sum + row.total, 0),
          waiting:
            !task.withdrawn_at &&
            status !== taskStatusByKey.signed &&
            ((mine !== undefined && mine.done < mine.total) ||
              (mayStart && status === taskStatusByKey.ready)),
        },
      ];
    }),
  );
  const filters: TaskListFilters = {
    query,
    status: search.state,
    kind: search.kind,
    reviewer: search.reviewer,
    due: search.due,
    changed: search.changed,
    waiting: search.waiting === true,
    sort: search.sort ?? "code",
  };
  const view = taskListView(tasks, looks, filters, now());
  const choices = taskFilterChoices(tasks, looks, now());
  const filtered = Boolean(
    query.trim() ||
      filters.status ||
      filters.kind ||
      filters.reviewer ||
      filters.due ||
      filters.changed ||
      filters.waiting,
  );
  const stillReading =
    loading || ((filtered || filters.sort === "finished") && tasks.some(reading));
  const clear = () => {
    setQuery("");
    keep({
      taskq: undefined,
      state: undefined,
      kind: undefined,
      reviewer: undefined,
      due: undefined,
      changed: undefined,
      waiting: undefined,
    });
  };
  const sortNames: Record<TaskSort, string> = {
    code: t`Task number`,
    changed: t`Last changed`,
    finished: t`Least finished`,
    due: t`Due soonest`,
    newest: t`Newest first`,
  };
  const kindNames = { review: t`Review`, annotate: t`Annotate`, count: t`Counting` };
  const dueNames: Record<TaskDue, string> = {
    overdue: t`Overdue`,
    week: t`Next 7 days`,
    none: t`No due date`,
  };
  const changedNames: Record<TaskChanged, string> = {
    today: t`Today`,
    week: t`Last 7 days`,
    month: t`Last 30 days`,
  };
  const offered = <Value extends string>(found: Value[], picked: Value | undefined) =>
    picked === undefined || found.includes(picked) ? found : [...found, picked];
  const kinds = offered(choices.kinds, filters.kind);
  const dues = offered(choices.due, filters.due);
  const changes = offered(choices.changed, filters.changed);
  const reviewers =
    filters.reviewer && !choices.reviewers.some((person) => person.id === filters.reviewer)
      ? [...choices.reviewers, { id: filters.reviewer, name: people.byId(filters.reviewer).name }]
      : choices.reviewers;
  if (failedToLoad(statesQuery)) {
    return (
      <LoadFailed title={<Trans>Review tasks could not load</Trans>} queries={[statesQuery]} />
    );
  }
  return (
    <>
      <TableCard
        toolbar={
          tasks.length > 0 ? (
            <div className="grid flex-1 gap-2.5" data-testid="tasks-toolbar">
              <div className="flex flex-wrap items-center gap-2">
                <SearchField
                  label={t`Search tasks or reviewers`}
                  value={query}
                  onValueChange={(next) => {
                    setQuery(next);
                    keep({ taskq: next || undefined });
                  }}
                />
                {kinds.length > 0 ? (
                  <FilterPicker
                    label={t`Kind`}
                    anyLabel={t`all`}
                    options={kinds.map((value) => ({ value, label: kindNames[value] }))}
                    value={filters.kind}
                    onValueChange={(next) => keep({ kind: next as ProjectSearch["kind"] })}
                  />
                ) : null}
                {reviewers.length > 0 ? (
                  <FilterPicker
                    label={t`Reviewer`}
                    anyLabel={t`anyone`}
                    options={reviewers.map((person) => ({ value: person.id, label: person.name }))}
                    value={filters.reviewer}
                    onValueChange={(next) => keep({ reviewer: next })}
                  />
                ) : null}
                {dues.length > 0 ? (
                  <FilterPicker
                    label={t`Due`}
                    anyOption={t`Any due date`}
                    options={dues.map((value) => ({ value, label: dueNames[value] }))}
                    value={filters.due}
                    onValueChange={(next) => keep({ due: next as TaskDue | undefined })}
                  />
                ) : null}
                {changes.length > 0 ? (
                  <FilterPicker
                    label={t`Changed`}
                    anyLabel={t`any time`}
                    anyOption={t`Any time`}
                    options={changes.map((value) => ({ value, label: changedNames[value] }))}
                    value={filters.changed}
                    onValueChange={(next) => keep({ changed: next as TaskChanged | undefined })}
                  />
                ) : null}
                {filtered ? (
                  <Button size="sm" variant="ghost" onClick={clear}>
                    <Trans>Clear filters</Trans>
                  </Button>
                ) : null}
                <span className="flex-1" />
                <Select
                  value={filters.sort}
                  onValueChange={(next) =>
                    keep({ sort: next && next !== "code" ? next : undefined })
                  }
                >
                  <SelectTrigger size="sm" aria-label={t`Sort tasks`}>
                    <SelectValue>{sortNames[filters.sort]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent align="end" alignItemWithTrigger={false}>
                    {taskSorts.map((value) => (
                      <SelectItem key={value} value={value}>
                        {sortNames[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {view.waitingCount > 0 || filters.waiting ? (
                  <FilterChip
                    pressed={filters.waiting}
                    onPressedChange={(on) => keep({ waiting: on || undefined })}
                  >
                    <Trans>Waiting for me</Trans>{" "}
                    <span className="font-mono tabular-nums">{view.waitingCount}</span>
                  </FilterChip>
                ) : null}
                {taskStatusKeys.map((key) => {
                  const label = taskStatusByKey[key];
                  const count = view.counts.get(label) ?? 0;
                  if (count === 0 && filters.status !== key) return null;
                  return (
                    <FilterChip
                      key={key}
                      pressed={filters.status === key}
                      onPressedChange={(on) => keep({ state: on ? key : undefined })}
                    >
                      {label} <span className="font-mono tabular-nums">{count}</span>
                    </FilterChip>
                  );
                })}
              </div>
            </div>
          ) : undefined
        }
        footer={
          tasks.length > 0 ? (
            <span>
              {filtered ? (
                <Trans>
                  {view.tasks.length} of {tasks.length} tasks
                </Trans>
              ) : (
                plurals(tasks.length, { one: "# task", other: "# tasks" })
              )}
            </span>
          ) : undefined
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className={headCell}>
                <Trans>Task</Trans>
              </TableHead>
              <TableHead className={headCell}>
                <Trans>Reviewers</Trans>
              </TableHead>
              <TableHead className={headCell}>
                <Trans>Due</Trans>
              </TableHead>
              <TableHead className={headCell}>
                <Trans>Status</Trans>
              </TableHead>
              <TableHead className={headCell}>
                <span className="sr-only">
                  <Trans>Action</Trans>
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {stillReading ? (
              <SkeletonTableRows label={t`Loading tasks`} rows={4} columns={5} />
            ) : null}
            {!stillReading && tasks.length === 0 ? (
              <TableEmpty
                colSpan={5}
                data-testid="tasks-empty"
                title={t`No review tasks in this project yet`}
                action={
                  mayStart ? (
                    <Button
                      variant="primary"
                      nativeButton={false}
                      render={
                        <Link
                          to="/projects/$projectId/tasks/new"
                          params={{ projectId: project.id }}
                        />
                      }
                    >
                      <Icon name="users" />
                      <Trans>New review task</Trans>
                    </Button>
                  ) : undefined
                }
              >
                <Trans>A review task hands slides to the people who check the AI results.</Trans>
              </TableEmpty>
            ) : null}
            {!stillReading && tasks.length > 0 && view.tasks.length === 0 ? (
              <TableEmpty
                colSpan={5}
                data-testid="tasks-no-match"
                title={t`No task matches these filters`}
                action={
                  <Button size="sm" onClick={clear}>
                    <Trans>Clear filters</Trans>
                  </Button>
                }
              />
            ) : null}
            {(stillReading ? [] : view.tasks).map((task) => (
              <TaskRow
                key={task.id}
                project={project}
                task={task}
                states={statesOf.get(task.id)}
                reading={reading(task)}
                team={team}
                notify={toast}
                mayManage={mayStart}
                onDelete={() => setDeleting(task)}
                onDetails={() => setDetailsOf(task.id)}
              />
            ))}
          </TableBody>
        </Table>
      </TableCard>
      {deleting ? (
        <DeleteTaskModal
          task={{
            id: deleting.id,
            code: deleting.code,
            name: deleting.name,
            projectId: deleting.project_id,
          }}
          onClose={() => setDeleting(null)}
          onDeleted={(gone) => {
            setDeleting(null);
            toast(t`${gone.code} was deleted`);
          }}
        />
      ) : null}
      {detailed ? (
        <TaskDetailsDrawer
          task={detailed}
          mayManage={mayStart}
          onClose={() => setDetailsOf(null)}
        />
      ) : null}
    </>
  );
}

function TaskRow({
  project,
  task,
  states,
  reading,
  team,
  notify,
  onDetails,
  onDelete,
  mayManage,
}: {
  mayManage: boolean;
  onDelete: () => void;
  project: Project;
  task: ReviewTask;
  states: ListedTaskStates | undefined;
  reading: boolean;
  team: TeamWorkload | undefined;
  notify: (message: ReactNode) => void;
  onDetails: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const sets = okData(useListProjectResultSets(project.id).data) ?? [];
  const restoring = useRestoreReviewTask();
  const restore = async () => {
    const res = await restoring.mutateAsync({ taskId: task.id });
    if (res.status !== 200) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetReviewTaskQueryKey(task.id) }),
      queryClient.invalidateQueries({ queryKey: getListReviewTasksQueryKey(project.id) }),
    ]);
    notify(t`${task.code} restored`);
  };
  const people = usePeople();
  const me = okData(useGetMe().data)?.user_id;
  const progress = reviewerProgress(states, me, task.kind);
  const status = taskStatus(states, progress, task.kind, task.count?.started);
  const firstSlide = states?.first_slide_id ?? undefined;
  const set = sets.find((candidate) => candidate.id === states?.first_result_set_id);
  const facts = [
    task.kind === "count" ? t`Counting` : null,
    set ? resultSetName(set.name.split(" ")[0] ?? set.name, set.model_version) : null,
    `${plural(task.slide_count, "slide")}${task.split === "even" ? t`, split evenly` : ""}`,
    task.blinded && task.kind !== "count" ? "blind" : null,
  ].filter(Boolean);
  const teamTask = team?.open.find((item) => item.id === task.id);
  const behindTeamRows = teamTask ? behindRows([teamTask]) : [];
  const fallbackBehind =
    teamTask === undefined
      ? [...progress]
          .filter((row) => row.counted && row.total > row.done)
          .sort((a, b) => b.total - b.done - (a.total - a.done))[0]
      : undefined;
  const targets =
    behindTeamRows.length > 0
      ? behindTeamRows.map(({ row }) => ({
          userId: row.user_id,
          done: row.slides_done,
          total: row.slides_assigned,
          asOf: team?.as_of ?? now().toISOString(),
        }))
      : fallbackBehind
        ? [
            {
              userId: fallbackBehind.userId,
              done: fallbackBehind.done,
              total: fallbackBehind.total,
              asOf: now().toISOString(),
            },
          ]
        : [];
  const [nudged, setNudged] = useState(false);
  const canNudge =
    mayManage &&
    !nudged &&
    status.label !== "Signed off" &&
    status.label !== "Ready to sign off" &&
    status.label !== "Counted" &&
    targets.length > 0;
  const nudgeNames = targets.map((item) => people.byId(item.userId).name);
  const sendNudge = async () => {
    if (targets.length === 0) return;
    const sent = await Promise.all(
      targets.map(async (item) => {
        const res = await nudgeReviewer(task.id, {
          user_id: item.userId,
          message: nudgeMessage(
            people.byId(item.userId).name,
            { code: task.code, due_on: task.due_on },
            { slides_done: item.done, slides_assigned: item.total },
            item.asOf,
          ),
        });
        return res.status === 201 ? item.userId : null;
      }),
    );
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getListTeamWorkloadQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetReviewTaskActivityQueryKey(task.id) }),
    ]);
    const nudgedIds = sent.filter((id): id is string => id !== null);
    if (nudgedIds.length === 0) return;
    setNudged(true);
    const names = nudgedIds.map((id) => people.byId(id).name);
    notify(t`Nudge sent to ${andJoin(names)}`);
  };
  return (
    <TableRow
      data-testid="task-row"
      className="[&>td]:px-4 [&>td]:py-(--density-list-row-y) [&>td]:whitespace-normal"
    >
      <TableCell>
        <span className="grid min-w-0 gap-0.5">
          <TextLink
            tone="title"
            data-testid="task-title"
            onClick={onDetails}
            className="block min-h-0"
          >
            <span className="font-mono">{task.code}</span> · {task.name}
          </TextLink>
          <small title={facts.join(" · ")} className="max-w-85 truncate text-caption text-fg-faint">
            {facts.join(" · ")}
          </small>
        </span>
      </TableCell>
      <TableCell>
        <div className="grid gap-2">
          {progress.length > 0 ? (
            progress.map((row) => (
              <div
                key={row.userId}
                className="grid grid-cols-[minmax(110px,150px)_minmax(40px,120px)_auto] items-center gap-3 text-caption"
              >
                <Person person={people.byId(row.userId)} size={22} />
                {row.counted ? (
                  <>
                    <ProgressBar
                      value={(100 * row.done) / Math.max(row.total, 1)}
                      aria-label={t`${people.byId(row.userId).name}, ${row.done} of ${plurals(row.total, { one: "# slide", other: "# slides" })}`}
                    />
                    <span className="font-mono whitespace-nowrap tabular-nums">
                      <Trans>
                        {row.done} of {row.total}
                      </Trans>
                    </span>
                  </>
                ) : null}
              </div>
            ))
          ) : (
            <span>{plurals(task.reviewer_count, { one: "# reviewer", other: "# reviewers" })}</span>
          )}
        </div>
      </TableCell>
      <TableCell className="whitespace-nowrap!">{dueText(task.due_on)}</TableCell>
      <TableCell>
        <span className="grid justify-items-start gap-0.5">
          {reading ? (
            <Skeleton className="h-5 w-20" />
          ) : (
            <StatusTag tone={status.tone}>{status.label}</StatusTag>
          )}
          <small className="text-caption text-fg-faint" data-testid="task-changed">
            <Trans>Changed {relativeTime(new Date(task.last_changed_at), now())}</Trans>
          </small>
        </span>
      </TableCell>
      <TableCell className="w-px text-right whitespace-nowrap">
        <span className="inline-flex items-center gap-2">
          {mayManage && status.label === "Ready to sign off" ? (
            <Button
              size="sm"
              variant="primary"
              nativeButton={false}
              render={<Link to="/tasks/$taskId/sign-off" params={{ taskId: task.id }} />}
            >
              <Trans>Sign off</Trans>
            </Button>
          ) : null}
          <TaskRowMenu
            taskId={task.id}
            projectId={project.id}
            code={task.code}
            kind={task.kind}
            signedOff={status.label === "Signed off"}
            manages={mayManage}
            firstSlide={firstSlide}
            slidesMode={startingModeOf(task)}
            nudgeTitle={canNudge ? t`Nudge ${andJoin(nudgeNames)}` : undefined}
            onNudge={canNudge ? () => void sendNudge() : undefined}
            notify={notify}
            onDetails={onDetails}
            onEdit={
              mayManage
                ? () => void navigate({ to: "/tasks/$taskId/edit", params: { taskId: task.id } })
                : undefined
            }
            onDuplicate={
              mayManage && !task.withdrawn_at
                ? () =>
                    void navigate({
                      to: "/projects/$projectId/tasks/new",
                      params: { projectId: project.id },
                      search: { step: "kind", copy: task.id },
                    })
                : undefined
            }
            onDelete={mayManage ? onDelete : undefined}
            onRestore={mayManage && task.withdrawn_at ? () => void restore() : undefined}
          />
        </span>
      </TableCell>
    </TableRow>
  );
}
