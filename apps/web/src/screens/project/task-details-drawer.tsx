import { plural as plurals } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  type ActivityEvent,
  getReviewTaskActivity,
  type ReviewTask,
  useGetMe,
  useGetReviewTask,
  useGetReviewTaskActivity,
  useGetReviewTaskStates,
} from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button, buttonVariants } from "@parfocal/ui/components/button";
import { DrawerPanel } from "@parfocal/ui/components/drawer-panel";
import { Person } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { StatusTag } from "@parfocal/ui/components/tag";
import { ZonePart } from "@parfocal/ui/components/zone";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { now } from "../../clock.ts";
import { slideLink } from "../../shell/slide-link.ts";
import { startingModeOf } from "../../viewer/viewer-mode.ts";
import { andJoin, formatClock, formatDayMonth, formatDue, relativeTime } from "../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { reviewerProgress, taskStatus } from "./model.ts";
import { usePeople } from "./people.ts";
import {
  type ActivityDay,
  type ActivityLine,
  attentionOf,
  foldActivity,
  slidesDone,
} from "./task-activity-model.ts";

const ago = (iso: string) => relativeTime(new Date(iso), now());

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
  const statesQuery = useGetReviewTaskStates(task.id);
  const detailQuery = useGetReviewTask(task.id);
  const activityQuery = useGetReviewTaskActivity(task.id);
  const states = okData(statesQuery.data);
  const detail = okData(detailQuery.data);
  const activity = okData(activityQuery.data);
  const needed = [statesQuery, detailQuery, activityQuery];
  const [older, setOlder] = useState<{ events: ActivityEvent[]; next: string | null } | null>(null);
  const [fetching, setFetching] = useState(false);
  const me = okData(useGetMe().data)?.user_id;
  const progress = reviewerProgress(states, me, task.kind);
  const status = taskStatus(states, progress, task.kind, task.count?.started);
  const review = task.kind === "review";
  const count = task.kind === "count";
  const firstSlide = detail?.slides[0]?.slide_id;
  const lastDecision = new Map(
    (activity?.reviewers ?? []).map((row) => [row.user_id, row.last_decision_at]),
  );
  const first = (id: string | null | undefined) => people.byId(id).name.split(" ")[0] ?? "";
  const who = (line: ActivityLine) =>
    line.userIds.length > 0 ? andJoin(line.userIds.map(first)) : t`Someone`;
  const slideNumber = (id: string) =>
    (detail?.slides.findIndex((slide) => slide.slide_id === id) ?? -1) + 1;

  const describe = (line: ActivityLine): string => {
    const names = who(line);
    const many = line.userIds.length > 1;
    switch (line.kind) {
      case "created":
        return t`${names} created the task`;
      case "assigned":
        return many ? t`${names} were assigned` : t`${names} was assigned`;
      case "decided":
        return line.count === 1
          ? t`${names} made a decision`
          : t`${names} made ${line.count} decisions`;
      case "submitted": {
        const slides = plurals(line.count, { one: "# slide", other: "# slides" });
        return t`${names} submitted ${slides}`;
      }
      case "nudged":
        return many ? t`${names} were nudged` : t`${names} was nudged`;
      case "edited": {
        const changes = line.changes.length > 0 ? andJoin(line.changes) : t`the task`;
        return t`${names} changed ${changes}`;
      }
      case "commented": {
        const only = line.slideIds.length === 1 ? slideNumber(line.slideIds[0] ?? "") : 0;
        if (only > 0) {
          return line.count === 1
            ? t`${names} commented on slide ${only}`
            : t`${names} left ${line.count} comments on slide ${only}`;
        }
        return line.count === 1 ? t`${names} commented` : t`${names} left ${line.count} comments`;
      }
      case "signed-off":
        return t`${names} signed off the task`;
    }
  };

  const dayLabel = (day: ActivityDay) => {
    if (day.daysAgo <= 0) return t`Today`;
    if (day.daysAgo === 1) return t`Yesterday`;
    return formatDayMonth(day.at);
  };

  const events = [...(activity?.events ?? []), ...(older?.events ?? [])];
  const next = older === null ? (activity?.next_before ?? null) : older.next;
  const days = foldActivity(events, now());

  const showOlder = async () => {
    if (next === null || fetching) return;
    setFetching(true);
    const page = okData(await getReviewTaskActivity(task.id, { before: next }));
    setFetching(false);
    if (page === undefined) return;
    setOlder({
      events: [...(older?.events ?? []), ...page.events],
      next: page.next_before ?? null,
    });
  };

  const names = progress.map((row) => first(row.userId));
  const open = activity?.open_disagreements ?? 0;
  const attention = attentionOf({
    open,
    signedOff: Boolean(states?.signed_off_at ?? activity?.signed_off_at),
    allDone: status.label === "Ready to sign off" || status.label === "Counted",
    dueOn: task.due_on ?? null,
    today: now(),
    behind: progress
      .filter((row) => row.counted)
      .map((row) => ({ name: first(row.userId), ...row })),
  });
  const slidesTotal = slidesDone(states);

  return (
    <DrawerPanel
      scrim
      label={t`Details of ${task.code}`}
      title={task.name}
      width={480}
      testId="task-details"
      onClose={onClose}
      footer={
        <>
          {firstSlide ? (
            <Link
              className={buttonVariants({ variant: "secondary" })}
              {...slideLink({
                projectId: task.project_id,
                slideId: firstSlide,
                taskId: task.id,
                mode: startingModeOf(task),
              })}
            >
              <Trans>Open slides</Trans>
            </Link>
          ) : null}
          {review && mayManage && activity ? (
            <Link
              className={buttonVariants({ variant: "secondary" })}
              to="/tasks/$taskId/evaluation"
              params={{ taskId: task.id }}
            >
              <Trans>Evaluation</Trans>
            </Link>
          ) : null}
          {count ? (
            <Link
              className={buttonVariants({ variant: "secondary" })}
              to="/tasks/$taskId/results"
              params={{ taskId: task.id }}
            >
              <Trans>Results</Trans>
            </Link>
          ) : null}
          <span className="flex-1" />
          {mayManage ? (
            <Link
              to="/tasks/$taskId/edit"
              params={{ taskId: task.id }}
              className={buttonVariants({ variant: "secondary" })}
            >
              <Trans>Edit task</Trans>
            </Link>
          ) : null}
        </>
      }
    >
      {needed.some(failedToLoad) ? (
        <LoadFailed title={<Trans>Task details could not load</Trans>} queries={needed} />
      ) : null}
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-body-sm text-fg-dim">
          <span>{task.code}</span>
          {count ? (
            <StatusTag>
              <Trans>Counting</Trans>
            </StatusTag>
          ) : null}
          <StatusTag tone={status.tone}>{status.label}</StatusTag>
          <span>{task.due_on ? t`Due ${formatDue(task.due_on)}` : t`No due date`}</span>
        </div>
        {task.description ? (
          <p className="m-0 text-body-sm whitespace-pre-wrap text-fg">{task.description}</p>
        ) : null}
      </div>
      {attention?.kind === "disagreements" ? (
        <Banner
          inline
          tone="warn"
          data-testid="details-attention"
          actions={
            mayManage ? (
              <Button
                size="sm"
                variant="primary"
                nativeButton={false}
                render={<Link to="/tasks/$taskId/disagreements" params={{ taskId: task.id }} />}
              >
                <Trans>Resolve</Trans>
              </Button>
            ) : undefined
          }
        >
          {names.length > 1
            ? t`${plurals(attention.open, { one: "# disagreement", other: "# disagreements" })} open between ${andJoin(names)}`
            : t`${plurals(attention.open, { one: "# disagreement", other: "# disagreements" })} open`}
        </Banner>
      ) : null}
      {!count && attention?.kind === "sign-off" ? (
        <Banner
          inline
          tone="info"
          icon="check"
          data-testid="details-attention"
          actions={
            mayManage ? (
              <Button
                size="sm"
                variant="primary"
                nativeButton={false}
                render={<Link to="/tasks/$taskId/sign-off" params={{ taskId: task.id }} />}
              >
                <Trans>Sign off</Trans>
              </Button>
            ) : undefined
          }
        >
          <Trans>Every slide is reviewed and ready to sign off</Trans>
        </Banner>
      ) : null}
      {attention?.kind === "behind" ? (
        <Banner inline tone="warn" data-testid="details-attention">
          {t`Past the due date, ${andJoin(attention.names)} not finished`}
        </Banner>
      ) : null}
      <ZonePart
        heading
        label={
          slidesTotal.total > 0
            ? t`Progress, ${slidesTotal.done} of ${slidesTotal.total} slides`
            : t`Progress`
        }
      >
        {progress.length === 0 ? (
          <span className="text-body-sm text-fg-dim">
            {count
              ? plurals(task.reviewer_count, { one: "# person", other: "# people" })
              : plurals(task.reviewer_count, { one: "# reviewer", other: "# reviewers" })}
          </span>
        ) : (
          <ul className="m-0 grid list-none gap-3 p-0">
            {progress.map((row) => {
              const last = lastDecision.get(row.userId);
              const unfinished = row.counted && row.done < row.total;
              return (
                <li
                  key={row.userId}
                  data-testid="details-reviewer"
                  className="grid grid-cols-[9.5rem_minmax(0,1fr)_3rem] items-center gap-x-3 text-body-sm"
                >
                  <span className="grid min-w-0 gap-0.5">
                    <Person person={people.byId(row.userId)} size={22} />
                    {unfinished ? (
                      <small className="pl-8 text-caption text-fg-faint">
                        {last ? t`active ${ago(last)}` : t`not started`}
                      </small>
                    ) : null}
                  </span>
                  {row.counted ? (
                    <>
                      <ProgressBar
                        value={(100 * row.done) / Math.max(row.total, 1)}
                        tone={unfinished ? "accent" : "ok"}
                        aria-label={t`${first(row.userId)}, ${row.done} of ${row.total}`}
                      />
                      <span className="text-right whitespace-nowrap tabular-nums text-fg">
                        {row.done}/{row.total}
                      </span>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </ZonePart>
      <ZonePart heading label={t`Activity`}>
        <div className="grid gap-4" data-testid="details-activity">
          {days.map((day) => (
            <section key={day.key} className="grid gap-1.5" data-testid="details-day">
              <h4 className="m-0 text-caption font-medium text-fg-faint">{dayLabel(day)}</h4>
              <ul className="m-0 grid list-none gap-1.5 p-0">
                {day.lines.map((line) => (
                  <li
                    key={line.key}
                    data-testid="details-line"
                    className="flex items-baseline justify-between gap-3 text-body-sm"
                  >
                    <span className="min-w-0 text-fg">{describe(line)}</span>
                    <span className="text-caption whitespace-nowrap tabular-nums text-fg-faint">
                      {formatClock(new Date(line.at))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {next !== null ? (
            <div>
              <Button size="sm" variant="ghost" busy={fetching} onClick={() => void showOlder()}>
                <Trans>Show older</Trans>
              </Button>
            </div>
          ) : null}
        </div>
      </ZonePart>
    </DrawerPanel>
  );
}
