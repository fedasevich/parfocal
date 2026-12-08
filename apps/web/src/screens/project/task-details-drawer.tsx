import { plural as plurals } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  type ActivityEvent,
  type ReviewTask,
  useGetReviewTask,
  useGetReviewTaskActivity,
  useGetReviewTaskStates,
} from "@parfocal/api-client";
import { buttonVariants } from "@parfocal/ui/components/button";
import { DrawerPanel } from "@parfocal/ui/components/drawer-panel";
import { Person } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { StatusTag } from "@parfocal/ui/components/tag";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { now } from "../../clock.ts";
import { slideLink } from "../../shell/slide-link.ts";
import { formatClock, formatDayMonth, formatDue, relativeTime } from "../format.ts";
import { okData } from "../placeholder.tsx";
import { reviewerProgress, taskStatus } from "./model.ts";
import { usePeople } from "./people.ts";

const stamp = (iso: string) => {
  const at = new Date(iso);
  return `${formatDayMonth(at)}, ${formatClock(at)}`;
};

const ago = (iso: string) => relativeTime(new Date(iso), now());

const linkClass =
  "rounded-sm text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className="m-0 text-body-sm font-medium text-fg-dim">{label}</h3>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 text-body-sm">
      <span className="text-fg-dim">{label}</span>
      <span className="text-fg">{children}</span>
    </div>
  );
}

export function TaskDetailsDrawer({
  task,
  mayManage = false,
  onClose,
}: {
  task: ReviewTask;
  mayManage?: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const people = usePeople();
  const states = okData(useGetReviewTaskStates(task.id).data);
  const detail = okData(useGetReviewTask(task.id).data);
  const activity = okData(useGetReviewTaskActivity(task.id).data);
  const progress = reviewerProgress(states);
  const status = taskStatus(states, progress);
  const review = (detail?.kind ?? task.kind) !== "annotate";
  const firstSlide = detail?.slides[0]?.slide_id;
  const lastDecision = new Map(
    (activity?.reviewers ?? []).map((row) => [row.user_id, row.last_decision_at]),
  );
  const name = (id: string | null | undefined) => people.byId(id).name;
  const describe = (event: ActivityEvent): string => {
    switch (event.kind) {
      case "created":
        return t`Created by ${name(event.user_id)}`;
      case "assigned":
        return t`Assigned to ${name(event.user_id)}`;
      case "decided":
        return t`${name(event.user_id)} made a decision`;
      case "submitted":
        return t`${name(event.user_id)} submitted a slide`;
      case "nudged":
        return t`${name(event.user_id)} was nudged`;
      case "edited":
        return t`The task was edited`;
      case "commented":
        return t`${name(event.user_id)} commented`;
      case "signed-off":
        return t`Signed off by ${name(event.user_id)}`;
    }
  };
  const open = activity?.open_disagreements ?? 0;
  return (
    <DrawerPanel
      scrim
      label={t`Details of ${task.code}`}
      title={`${task.code} · ${task.name}`}
      width={480}
      testId="task-details"
      onClose={onClose}
      footer={
        mayManage ? (
          <>
            <span className="flex-1" />
            <Link
              to="/tasks/$taskId/edit"
              params={{ taskId: task.id }}
              className={buttonVariants({ variant: "primary" })}
            >
              <Trans>Edit task</Trans>
            </Link>
          </>
        ) : undefined
      }
    >
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusTag tone={status.tone}>{status.label}</StatusTag>
          <span className="text-body-sm text-fg-dim">
            <Trans>Changed {ago(task.last_changed_at)}</Trans>
          </span>
        </div>
        {task.description ? (
          <p className="m-0 text-body-sm whitespace-pre-wrap text-fg">{task.description}</p>
        ) : null}
      </div>
      <Part label={t`Dates`}>
        <Fact label={t`Created`}>
          {stamp(task.created_at)}
          {task.created_by_user_id ? <Trans> by {name(task.created_by_user_id)}</Trans> : null}
        </Fact>
        <Fact label={t`Last change`}>{stamp(task.last_changed_at)}</Fact>
        <Fact label={t`Due`}>{task.due_on ? formatDue(task.due_on) : t`No due date`}</Fact>
        {activity?.signed_off_at ? (
          <Fact label={t`Signed off`}>{stamp(activity.signed_off_at)}</Fact>
        ) : null}
      </Part>
      <Part label={t`Reviewers`}>
        {progress.length === 0 ? (
          <span className="text-body-sm text-fg-dim">
            {plurals(task.reviewer_count, { one: "# reviewer", other: "# reviewers" })}
          </span>
        ) : (
          <ul className="m-0 grid list-none gap-2.5 p-0">
            {progress.map((row) => {
              const last = lastDecision.get(row.userId);
              return (
                <li
                  key={row.userId}
                  data-testid="details-reviewer"
                  className="grid grid-cols-[minmax(0,1fr)_96px_auto] items-center gap-3 text-body-sm"
                >
                  <span className="grid min-w-0 gap-0.5">
                    <Person person={people.byId(row.userId)} size={22} />
                    <small className="pl-8 text-caption text-fg-faint">
                      {last ? t`Last decision ${ago(last)}` : t`No decisions yet`}
                    </small>
                  </span>
                  <ProgressBar
                    value={(100 * row.done) / Math.max(row.total, 1)}
                    aria-label={t`${name(row.userId)}, ${row.done} of ${row.total}`}
                  />
                  <span className="font-mono whitespace-nowrap tabular-nums">
                    <Trans>
                      {row.done} of {row.total}
                    </Trans>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Part>
      <Part label={t`Recent activity`}>
        <ul className="m-0 grid list-none gap-2 p-0" data-testid="details-activity">
          {(activity?.events ?? [])
            .filter((event) => event.kind !== "created")
            .map((event) => (
              <li
                key={`${event.kind}-${event.user_id ?? ""}-${event.at}`}
                className="flex items-baseline justify-between gap-3 text-body-sm"
              >
                <span className="min-w-0 text-fg">{describe(event)}</span>
                <span className="whitespace-nowrap text-caption text-fg-faint">
                  {ago(event.at)}
                </span>
              </li>
            ))}
        </ul>
      </Part>
      <nav aria-label={t`Task pages`} className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
        {firstSlide ? (
          <Link
            className={linkClass}
            {...slideLink({ projectId: task.project_id, slideId: firstSlide, taskId: task.id })}
          >
            <Trans>Slides</Trans>
          </Link>
        ) : null}
        {review ? (
          <>
            <Link className={linkClass} to="/tasks/$taskId/evaluation" params={{ taskId: task.id }}>
              <Trans>Evaluation</Trans>
            </Link>
            <Link
              className={linkClass}
              to="/tasks/$taskId/disagreements"
              params={{ taskId: task.id }}
            >
              {open > 0 ? <Trans>Disagreements, {open} open</Trans> : <Trans>Disagreements</Trans>}
            </Link>
          </>
        ) : null}
      </nav>
    </DrawerPanel>
  );
}
