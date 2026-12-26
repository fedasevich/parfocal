import { Trans, useLingui } from "@lingui/react/macro";
import {
  cancelModelRun,
  getListModelRunsQueryKey,
  getListMyJobsQueryKey,
  type ModelRun,
  type MyJob,
  resumeModelRun,
  useGetModelRun,
  useListModelRuns,
  useListProjectModels,
  useMoveModelRun,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { JobSlideList, JobSlideRow, JobStepList } from "@parfocal/ui/components/job-steps";
import { JobWindow } from "@parfocal/ui/components/job-window";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { Zone } from "@parfocal/ui/components/zone";
import { useBusy } from "@parfocal/ui/hooks/use-busy";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { now } from "../../clock.ts";
import { resumedMessage, useJobsTray, useResumeJob } from "../../shell/jobs-tray.tsx";
import { busyPollMs, useMyJobs } from "../../shell/use-my-jobs.ts";
import { failedToLoad } from "../load-failed.tsx";
import { LoadFailedModal } from "../load-failed-modal.tsx";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { slideThumbUrl } from "../slide-thumb-url.ts";
import { tellFailure } from "../tell-failure.ts";
import {
  cancellableRuns,
  canOpenSlide,
  gpuText,
  isFinished,
  isSettled,
  knownMinutes,
  pausedRuns,
  plural,
  runNumbers,
  runSummary,
  slidePercent,
  slideTone,
  slideValueText,
  startedText,
  stepsDone,
  stepsOf,
} from "./model.ts";
import { dollars } from "./projected-estimate.ts";

type JobWindowScreenProps = {
  projectId: string;
  jobId: string;
  onClose: () => void;
};

const parfocalGpu = "Parfocal GPU";

export function JobWindowScreen({ projectId, jobId, onClose }: JobWindowScreenProps) {
  const { t } = useLingui();
  const myJobs = useMyJobs();
  const job = myJobs.jobs?.find((item) => item.id === jobId);
  const byId = useGetModelRun(projectId, jobId);
  const batchId = okData(byId.data)?.batch_id ?? jobId;
  const runsQuery = useListModelRuns(
    projectId,
    { batch_id: batchId },
    {
      query: {
        enabled: !byId.isPending,
        refetchInterval: job !== undefined && !isFinished(job) ? busyPollMs : false,
      },
    },
  );
  const runs = okData(runsQuery.data);
  const needed = [myJobs.query, runsQuery];
  if (needed.some(failedToLoad)) {
    return (
      <LoadFailedModal
        heading={t`Job`}
        title={t`The job could not load`}
        queries={needed}
        onClose={onClose}
      />
    );
  }
  if (myJobs.jobs && !job) {
    return (
      <SmallModal
        open
        onOpenChange={(open) => (open ? undefined : onClose())}
        width={480}
        title={t`Job`}
        showCancel={false}
        primaryLabel={t`Close`}
        onPrimary={onClose}
      >
        <SmallModalZone>
          <p className="m-0">
            <Trans>
              This job is not in your jobs list any more, or someone else started it. Model runs
              stay listed in <Link to="/ai-runs">AI runs</Link>.
            </Trans>
          </p>
        </SmallModalZone>
      </SmallModal>
    );
  }
  if (!job || !runs) return null;
  return <JobWindowBody job={job} runs={runs} projectId={projectId} onClose={onClose} />;
}

function minutesSince(at: string, today: Date) {
  return Math.max(0, Math.round((today.getTime() - new Date(at).getTime()) / 60000));
}

function JobWindowBody({
  job,
  runs,
  projectId,
  onClose,
}: {
  job: MyJob;
  runs: ModelRun[];
  projectId: string;
  onClose: () => void;
}) {
  const { t } = useLingui();

  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    runs[0] ? { [runs[0].id]: true } : {},
  );
  const tray = useJobsTray();
  const queryClient = useQueryClient();
  const [working, runWork] = useBusy();
  const [pressed, setPressed] = useState<"cancel" | "resume" | "move" | null>(null);
  const press = (which: "cancel" | "resume" | "move", work: () => Promise<void>) => {
    setPressed(which);
    void runWork(work).catch((error: unknown) => {
      tellFailure(error);
      void refresh();
    });
  };
  const resume = useResumeJob();
  const move = useMoveModelRun();
  const personOf = usePeople();
  const models = okData(useListProjectModels(projectId).data) ?? [];
  const today = now();
  const summary = runSummary(job);
  const detector = runs[0]?.parameters.detector;
  const model = models.find((item) => item.name === detector?.name);
  const by = personOf(job.started_by_user_id)?.name ?? "";
  const fileOf = (run: ModelRun) =>
    job.slides.find((slide) => slide.id === run.slide_id)?.file ?? run.slide_id;
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: getListModelRunsQueryKey(projectId) });
    await queryClient.invalidateQueries({ queryKey: getListMyJobsQueryKey() });
  };
  const resumeNow = async () => {
    tray.notify(resumedMessage(await resume(job)));
  };
  const moveToGpu = async () => {
    const paused = pausedRuns(runs);
    for (const run of paused) {
      await move.mutateAsync({ projectId, runId: run.id, data: { server: parfocalGpu } });
    }
    await refresh();
    const tile = paused[0]?.stages.find((stage) => stage.status === "running")?.units_done;
    const left = knownMinutes(
      queryClient
        .getQueryData<{ data: MyJob[] }>(getListMyJobsQueryKey())
        ?.data.find((item) => item.id === job.id)?.minutes_left,
    );
    const from = tile ?? 0;
    tray.notify(
      left === null
        ? t`Moved to the ${parfocalGpu}. It picks up from tile ${from}.`
        : t`Moved to the ${parfocalGpu}. It picks up from tile ${from}, about ${left} min left.`,
    );
  };
  const cancel = async () => {
    const stopped = cancellableRuns(runs);
    if (stopped.length === 0) return;
    for (const run of stopped) await cancelModelRun(projectId, run.id);
    await refresh();
    onClose();
    tray.notify(t`Run cancelled. Slides that finished keep their results.`, () => {
      void Promise.all(stopped.map((run) => resumeModelRun(projectId, run.id))).then(refresh);
    });
  };
  const gpu = gpuText(runs);
  const numbers = runNumbers(runs);
  const count = (value: number) => value.toLocaleString("en-US");
  const keptLines: string[] = [];
  if (numbers?.kept != null) {
    keptLines.push(t`${count(numbers.kept)} cells kept inside the area`);
    if (numbers.dropped != null) {
      keptLines.push(
        t`${count(numbers.dropped)} cells dropped because their centre lies outside it`,
      );
    }
    if (numbers.stored != null)
      keptLines.push(t`${count(numbers.stored)} cells stored in the result`);
  }
  if (numbers !== null && numbers.seconds > 0) {
    const seconds = numbers.seconds.toFixed(1);
    keptLines.push(
      numbers.dollars === null
        ? t`${seconds} GPU seconds`
        : t`${seconds} GPU seconds, ${dollars(numbers.dollars)}`,
    );
  } else if (numbers !== null) {
    keptLines.push(
      isSettled(summary)
        ? t`No GPU time was recorded for this run, so its cost is not known`
        : t`No GPU time counted yet`,
    );
  }
  const keptSub =
    numbers?.kept != null && numbers.stored != null && numbers.stored < numbers.kept
      ? t`The stored count is lower than the kept count because a cell seen in two overlapping tiles is stored once.`
      : undefined;
  const footer = isSettled(summary) ? (
    <>
      <span className="flex-1" />
      <Button variant="ghost" onClick={onClose}>
        <Trans>Close</Trans>
      </Button>
      <Button
        variant="primary"
        nativeButton={false}
        render={<Link to="/projects/$projectId" params={{ projectId: job.project.id }} />}
      >
        <Trans>Open the project</Trans>
      </Button>
    </>
  ) : (
    <>
      <Button
        variant="ghost"
        busy={working && pressed === "cancel"}
        onClick={() => press("cancel", cancel)}
      >
        <Trans>Cancel the run</Trans>
      </Button>
      <span className="flex-1" />
      <Button variant={summary.state === "paused" ? "secondary" : "primary"} onClick={onClose}>
        <Trans>Close, it keeps going</Trans>
      </Button>
    </>
  );
  return (
    <JobWindow
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={`${job.title} · ${summary.state}`}
      subtitle={[job.project.code, startedText(job, by, today), summary.text, gpu]
        .filter(Boolean)
        .join(" · ")}
      footer={footer}
    >
      {summary.state === "paused" && job.pause ? (
        <Zone
          highlight="warn"
          title={
            <span className="inline-flex items-center gap-2">
              <Icon name="pause" />
              <Trans>
                Paused at {job.percent}
                %: the lab server stopped answering
              </Trans>
            </span>
          }
          sub={t`${job.pause.server} has not answered for ${plural(minutesSince(job.pause.since, today), "minute")}. Nothing is lost. The run picks up from the last finished tile when it resumes.`}
        >
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={working && pressed !== "resume"}
              busy={working && pressed === "resume"}
              onClick={() => press("resume", resumeNow)}
            >
              <Trans>Resume now</Trans>
            </Button>
            <Button
              disabled={working && pressed !== "move"}
              busy={working && pressed === "move"}
              onClick={() => press("move", moveToGpu)}
            >
              <Trans>Move it to the {parfocalGpu}</Trans>
            </Button>
          </div>
        </Zone>
      ) : null}
      {numbers ? (
        <Zone title={t`What the run kept and what it cost`} sub={keptSub}>
          <ul className="m-0 list-none space-y-1 p-0 text-body" data-testid="run-numbers">
            {keptLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Zone>
      ) : null}
      <JobSlideList>
        {runs.map((run) => {
          const steps = stepsOf(run, { model, resultSet: job.title });
          return (
            <JobSlideRow
              key={run.id}
              name={fileOf(run)}
              percent={slidePercent(run)}
              valueText={slideValueText(run)}
              tone={slideTone(run)}
              thumbnail={slideThumbUrl(run.slide_id)}
              stepsDone={Math.min(stepsDone(run), steps.length)}
              stepsTotal={steps.length}
              open={open[run.id] ?? false}
              onOpenChange={(next) => setOpen({ ...open, [run.id]: next })}
            >
              <JobStepList
                steps={steps}
                footer={
                  canOpenSlide(run) ? (
                    <Button
                      size="sm"
                      nativeButton={false}
                      render={
                        <Link
                          to="/projects/$projectId/slides/$slideId"
                          params={{ projectId: job.project.id, slideId: run.slide_id }}
                        />
                      }
                    >
                      {run.status === "done" ? t`Open the slide` : t`Open now with what is ready`}
                    </Button>
                  ) : undefined
                }
              />
            </JobSlideRow>
          );
        })}
      </JobSlideList>
    </JobWindow>
  );
}
