import { plural as plurals, t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  type Project,
  type ReviewTask,
  useGetReviewTask,
  useGetReviewTaskStates,
  useListProjectResultSets,
} from "@parfocal/api-client";
import { Button, buttonVariants } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Person } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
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
import { StatusTag } from "@parfocal/ui/components/tag";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { slideLink } from "../../shell/slide-link.ts";
import { useCanStartTask } from "../../viewer/start-task-with-slide.tsx";
import { formatDue, plural } from "../format.ts";
import { okData } from "../placeholder.tsx";
import { reviewerProgress, taskStatus } from "./model.ts";
import { usePeople } from "./people.ts";
import { TaskRowMenu } from "./task-row-menu.tsx";
import { TaskSettingsDrawer } from "./task-settings-drawer.tsx";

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
  const [settingsOf, setSettingsOf] = useState<string | null>(null);
  const mayStart = useCanStartTask(project.id, false);
  const opened = tasks.find((task) => task.id === settingsOf);
  return (
    <>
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
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                project={project}
                task={task}
                notify={toast}
                onSettings={() => setSettingsOf(task.id)}
              />
            ))}
          </TableBody>
        </Table>
      </div>
      {opened ? (
        <TaskSettingsDrawer task={opened} onClose={() => setSettingsOf(null)} toast={toast} />
      ) : null}
    </>
  );
}

function TaskRow({
  project,
  task,
  notify,
  onSettings,
}: {
  project: Project;
  task: ReviewTask;
  notify: (message: ReactNode) => void;
  onSettings: () => void;
}) {
  const { t } = useLingui();

  const states = okData(useGetReviewTaskStates(task.id).data);
  const detail = okData(useGetReviewTask(task.id).data);
  const sets = okData(useListProjectResultSets(project.id).data) ?? [];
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
  const behind = [...progress].sort((a, b) => b.total - b.done - (a.total - a.done))[0];
  return (
    <TableRow
      data-testid="task-row"
      className="[&>td]:px-4 [&>td]:py-(--density-list-row-y) [&>td]:whitespace-normal"
    >
      <TableCell>
        <span className="grid min-w-0 gap-0.5">
          <b className="font-semibold text-fg">
            <span className="font-mono">{task.code}</span> · {task.name}
          </b>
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
        <StatusTag tone={status.tone}>{status.label}</StatusTag>
      </TableCell>
      <TableCell className="w-px text-right whitespace-nowrap">
        <span className="inline-flex items-center gap-2">
          {firstSlide ? (
            <Link
              {...slideLink({ projectId: project.id, slideId: firstSlide, taskId: task.id })}
              title={t`Open the slides of this task in the full viewer`}
              data-testid="task-slides"
              className={buttonVariants({ size: "sm" })}
            >
              <Icon name="eye" />
              <Trans>Slides</Trans>
            </Link>
          ) : null}
          {status.label === "Signed off" ? null : status.label === "Ready to sign off" ? (
            <Button
              size="sm"
              variant="primary"
              nativeButton={false}
              render={<Link to="/tasks/$taskId/sign-off" params={{ taskId: task.id }} />}
            >
              <Trans>Sign off</Trans>
            </Button>
          ) : (
            <Button
              size="sm"
              title={behind ? t`Nudge ${people.byId(behind.userId).name}` : t`Nudge`}
              nativeButton={false}
              render={<Link to="/team" search={{ scene: "nudge" }} />}
            >
              <Icon name="bell" />
              <Trans>Nudge</Trans>
            </Button>
          )}
          <TaskRowMenu
            taskId={task.id}
            code={task.code}
            review={detail?.kind !== "annotate"}
            signedOff={status.label === "Signed off"}
            notify={notify}
            onSettings={onSettings}
          />
        </span>
      </TableCell>
    </TableRow>
  );
}
