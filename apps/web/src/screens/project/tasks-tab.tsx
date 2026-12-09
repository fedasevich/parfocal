import { plural as plurals, t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetReviewTaskActivityQueryKey,
  getGetReviewTaskQueryKey,
  getGetReviewTaskStatesQueryOptions,
  getListReviewTasksQueryKey,
  getListTeamWorkloadQueryKey,
  nudgeReviewer,
  type Project,
  type ReviewTask,
  type TeamWorkload,
  useGetReviewTask,
  useGetReviewTaskStates,
  useListProjectResultSets,
  useListTeamWorkload,
  useRestoreReviewTask,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Input } from "@parfocal/ui/components/input";
import { Person } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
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
import { FilterChip, StatusTag } from "@parfocal/ui/components/tag";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { now } from "../../clock.ts";
import { useCanStartTask } from "../../viewer/start-task-with-slide.tsx";
import { andJoin, formatDue, plural, relativeTime } from "../format.ts";
import { okData } from "../placeholder.tsx";
import { behindRows, nudgeMessage } from "../team/team-text.ts";
import { DeleteTaskModal } from "./delete-task-modal.tsx";
import { reviewerProgress, taskStatus } from "./model.ts";
import { usePeople } from "./people.ts";
import { TaskDetailsDrawer } from "./task-details-drawer.tsx";
import { type TaskSort, taskListView, taskStatusLabels } from "./task-list-view.ts";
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
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [kind, setKind] = useState<ReviewTask["kind"] | undefined>(undefined);
  const [sort, setSort] = useState<TaskSort>("code");
  const states = useQueries({
    queries: tasks.map((task) => getGetReviewTaskStatesQueryOptions(task.id)),
  });
  const looks = new Map(
    tasks.map((task, index) => {
      const data = okData(states[index]?.data);
      const progress = reviewerProgress(data);
      return [
        task.id,
        {
          status: taskStatus(data, progress).label,
          reviewers: progress.map((row) => people.byId(row.userId).name),
        },
      ];
    }),
  );
  const view = taskListView(tasks, looks, { query, status, kind, sort });
  const kinds = new Set(tasks.map((task) => task.kind));
  const filtered = Boolean(query.trim() || status || kind);
  const clear = () => {
    setQuery("");
    setStatus(undefined);
    setKind(undefined);
  };
  return (
    <>
      {tasks.length > 0 ? (
        <div className="grid flex-none gap-2.5" data-testid="tasks-toolbar">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-72 max-w-full">
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-faint"
              />
              <Input
                type="search"
                aria-label={t`Search tasks or reviewers`}
                placeholder={t`Search tasks or reviewers`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-7 pl-8 text-caption"
              />
            </div>
            {kinds.size > 1 ? (
              <Select
                value={kind ?? "all"}
                onValueChange={(next) =>
                  setKind(
                    next === "all" || next === null ? undefined : (next as ReviewTask["kind"]),
                  )
                }
              >
                <SelectTrigger size="sm" aria-label={t`Kind`}>
                  <SelectValue>
                    {kind === "review"
                      ? t`Kind: review`
                      : kind === "annotate"
                        ? t`Kind: annotate`
                        : t`Kind: all`}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent align="start" alignItemWithTrigger={false}>
                  <SelectItem value="all">{t`All`}</SelectItem>
                  <SelectItem value="review">{t`Review`}</SelectItem>
                  <SelectItem value="annotate">{t`Annotate`}</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
            <span className="flex-1" />
            <Select value={sort} onValueChange={(next) => setSort(next ?? "code")}>
              <SelectTrigger size="sm" aria-label={t`Sort tasks`}>
                <SelectValue>
                  {sort === "due"
                    ? t`Due soonest`
                    : sort === "newest"
                      ? t`Newest first`
                      : t`Task number`}
                </SelectValue>
              </SelectTrigger>
              <SelectContent align="end" alignItemWithTrigger={false}>
                <SelectItem value="code">{t`Task number`}</SelectItem>
                <SelectItem value="due">{t`Due soonest`}</SelectItem>
                <SelectItem value="newest">{t`Newest first`}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {taskStatusLabels.map((label) => {
              const count = view.counts.get(label) ?? 0;
              if (count === 0 && status !== label) return null;
              return (
                <FilterChip
                  key={label}
                  pressed={status === label}
                  onPressedChange={(on) => setStatus(on ? label : undefined)}
                >
                  {label} <span className="font-mono tabular-nums">{count}</span>
                </FilterChip>
              );
            })}
            <span className="ml-auto text-caption whitespace-nowrap text-fg-faint">
              {filtered ? (
                <Trans>
                  {view.tasks.length} of {tasks.length} tasks
                </Trans>
              ) : (
                plurals(tasks.length, { one: "# task", other: "# tasks" })
              )}
            </span>
            {filtered ? (
              <button
                type="button"
                onClick={clear}
                className="cursor-pointer border-0 bg-transparent p-0 text-body-sm font-medium whitespace-nowrap text-accent hover:underline"
              >
                <Trans>Clear filters</Trans>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="flex-none overflow-auto rounded-zone border border-line bg-surf-panel">
        <Table containerClassName="overflow-visible">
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
            {loading ? <SkeletonTableRows label={t`Loading tasks`} rows={4} columns={5} /> : null}
            {!loading && tasks.length === 0 ? (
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
            {!loading && tasks.length > 0 && view.tasks.length === 0 ? (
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
            {view.tasks.map((task) => (
              <TaskRow
                key={task.id}
                project={project}
                task={task}
                team={team}
                notify={toast}
                mayManage={mayStart}
                onDelete={() => setDeleting(task)}
                onDetails={() => setDetailsOf(task.id)}
              />
            ))}
          </TableBody>
        </Table>
      </div>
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
  team: TeamWorkload | undefined;
  notify: (message: ReactNode) => void;
  onDetails: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const states = okData(useGetReviewTaskStates(task.id).data);
  const detail = okData(useGetReviewTask(task.id).data);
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
  const progress = reviewerProgress(states);
  const status = taskStatus(states, progress);
  const firstSlide = detail?.slides[0]?.slide_id;
  const set = sets.find((candidate) => candidate.id === detail?.slides[0]?.result_set_id);
  const facts = [
    set ? `${set.name.split(" ")[0]} ${set.model_version}` : null,
    `${plural(task.slide_count, "slide")}${task.split === "even" ? t`, split evenly` : ""}`,
    task.blinded ? "blind" : null,
  ].filter(Boolean);
  const teamTask = team?.open.find((item) => item.id === task.id);
  const behindTeamRows = teamTask ? behindRows([teamTask]) : [];
  const fallbackBehind =
    teamTask === undefined
      ? [...progress]
          .filter((row) => row.total > row.done)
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
          <button
            type="button"
            data-testid="task-title"
            onClick={onDetails}
            className="m-0 cursor-pointer rounded-sm border-0 bg-transparent p-0 text-left font-semibold text-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="font-mono">{task.code}</span> · {task.name}
          </button>
          <small className="max-w-85 truncate text-caption text-fg-faint">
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
                className="grid grid-cols-[minmax(0,150px)_minmax(48px,120px)_auto] items-center gap-3 text-caption"
              >
                <Person person={people.byId(row.userId)} size={22} />
                <ProgressBar
                  value={(100 * row.done) / Math.max(row.total, 1)}
                  aria-label={t`${people.byId(row.userId).name}, ${row.done} of ${plurals(row.total, { one: "# slide", other: "# slides" })}`}
                />
                <span className="font-mono whitespace-nowrap tabular-nums">
                  <Trans>
                    {row.done} of {row.total}
                  </Trans>
                </span>
              </div>
            ))
          ) : (
            <span>
              <Trans>{task.reviewer_count} reviewer</Trans>
              {task.reviewer_count === 1 ? "" : t`s`}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="whitespace-nowrap!">{dueText(task.due_on)}</TableCell>
      <TableCell>
        <span className="grid justify-items-start gap-0.5">
          <StatusTag tone={status.tone}>{status.label}</StatusTag>
          <small className="text-caption text-fg-faint" data-testid="task-changed">
            <Trans>Changed {relativeTime(new Date(task.last_changed_at), now())}</Trans>
          </small>
        </span>
      </TableCell>
      <TableCell className="w-px text-right whitespace-nowrap">
        <span className="inline-flex items-center gap-2">
          {status.label === "Ready to sign off" ? (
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
            review={detail?.kind !== "annotate"}
            signedOff={status.label === "Signed off"}
            firstSlide={firstSlide}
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
              mayManage && !detail?.withdrawn_at
                ? () =>
                    void navigate({
                      to: "/projects/$projectId/tasks/new",
                      params: { projectId: project.id },
                      search: { step: "kind", copy: task.id },
                    })
                : undefined
            }
            onDelete={mayManage ? onDelete : undefined}
            onRestore={mayManage && detail?.withdrawn_at ? () => void restore() : undefined}
          />
        </span>
      </TableCell>
    </TableRow>
  );
}
