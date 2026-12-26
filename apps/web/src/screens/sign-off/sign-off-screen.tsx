import { plural as plurals, t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  getGetReviewTaskStatesQueryKey,
  getGetSignOffSummaryQueryKey,
  getListReviewTasksQueryKey,
  type SignOffSummary,
  useGetMe,
  useGetReviewTask,
  useGetSignOffSummary,
  useGetTaskEvaluation,
  useSignOffReviewTask,
  useStartEvaluationVersion,
} from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Checkbox } from "@parfocal/ui/components/checkbox";
import { KeyValueList } from "@parfocal/ui/components/connect-model";
import { ReadinessList, ReadinessRow } from "@parfocal/ui/components/disagreements";
import { MetricTiles } from "@parfocal/ui/components/evaluation-report";
import { Icon } from "@parfocal/ui/components/icon";
import { Loader } from "@parfocal/ui/components/loader";
import { Person } from "@parfocal/ui/components/person";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { StatusTag } from "@parfocal/ui/components/tag";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useBesideTour } from "../../help/tour-state.ts";
import { slideLink } from "../../shell/slide-link.ts";
import { useTaskRun } from "../../telemetry/use-task-timing.ts";
import { AdjudicationRows, useTaskAdjudications } from "../disagreements/adjudication-rows.tsx";
import { downloadExport } from "../evaluation/download-export.ts";
import { headlineTiles, personMetrics } from "../evaluation/numbers.ts";
import { andJoin } from "../format.ts";
import { ProjectBackground } from "../jobs/project-background.tsx";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { personProp, usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { useScreenToast } from "../project/screen-toast.tsx";
import { closeOn, ReasonModal, useSignature } from "../small-modals.tsx";
import { resolvedParts, undecidedObjects } from "./counts.ts";

export type SignOffScene = "blocked" | "ready" | "ssofail" | "signed" | "amend";

const exportsList = lazyText(() => [
  { key: "pdf", label: t`Evaluation report`, format: "PDF" },
  { key: "decisions", label: t`Decisions per object`, format: "CSV" },
  { key: "json", label: t`Reviewed annotations`, format: "Parfocal JSON" },
  { key: "geojson", label: t`Reviewed annotations`, format: "GeoJSON" },
]);

const longDate = (iso: string) => {
  const date = new Date(iso);
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
};

const shortDate = (iso: string) => {
  const date = new Date(iso);
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
};

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

export function SignOffScreen({ taskId, scene }: { taskId: string; scene: SignOffScene }) {
  const { t } = useLingui();
  const taskQuery = useGetReviewTask(taskId);
  const task = okData(taskQuery.data);
  if (failedToLoad(taskQuery)) {
    return (
      <main className="p-8">
        <LoadFailed title={<Trans>The sign-off could not load</Trans>} queries={[taskQuery]} />
      </main>
    );
  }
  if (!task) return <Loader label={t`Opening the task`} size="page" />;
  if (task.kind === "annotate") {
    return (
      <ProjectBackground projectId={task.project_id} tab="tasks">
        <AnnotateSignOff
          taskId={taskId}
          projectId={task.project_id}
          taskCode={task.code}
          taskName={task.name}
          firstSlideId={task.slides[0]?.slide_id}
        />
      </ProjectBackground>
    );
  }
  return (
    <ProjectBackground projectId={task.project_id} tab="tasks">
      <SignOffModal
        key={scene}
        taskId={taskId}
        projectId={task.project_id}
        taskCode={task.code}
        taskName={task.name}
        scene={scene}
      />
    </ProjectBackground>
  );
}

function AnnotateSignOff({
  taskId,
  projectId,
  taskCode,
  taskName,
  firstSlideId,
}: {
  taskId: string;
  projectId: string;
  taskCode: string;
  taskName: string;
  firstSlideId: string | undefined;
}) {
  const { t } = useLingui();
  const besideTour = useBesideTour();
  const navigate = useNavigate();
  const toProject = () =>
    void navigate({ to: "/projects/$projectId", params: { projectId }, search: { tab: "tasks" } });
  return (
    <SmallModal
      open
      {...besideTour}
      onOpenChange={closeOn(toProject)}
      width={480}
      title={t`Sign off ${taskCode}`}
      subtitle={taskName}
      showCancel={false}
      secondaryAction={
        <Button onClick={toProject}>
          <Trans>Back to the project</Trans>
        </Button>
      }
      primaryLabel={<Trans>Open the task</Trans>}
      onPrimary={() =>
        firstSlideId === undefined
          ? toProject()
          : void navigate(
              slideLink({
                projectId,
                slideId: firstSlideId,
                taskId,
                mode: "annotate",
                tab: "objects",
              }),
            )
      }
    >
      <SmallModalZone>
        <p data-testid="sign-off-annotate" className="m-0 text-body-sm">
          <Trans>
            This is an annotate task. Each slide is signed off on its own in the viewer, under
            Objects, once its experts have checked it.
          </Trans>
        </p>
      </SmallModalZone>
    </SmallModal>
  );
}

function SignOffModal({
  taskId,
  projectId,
  taskCode,
  taskName,
  scene,
}: {
  taskId: string;
  projectId: string;
  taskCode: string;
  taskName: string;
  scene: SignOffScene;
}) {
  const { t } = useLingui();

  const besideTour = useBesideTour();
  const summaryQuery = useGetSignOffSummary(taskId, { query: { staleTime: 0 } });
  const summary = okData(summaryQuery.data);
  const evaluation = okData(useGetTaskEvaluation(taskId).data);
  const adjudicated = useTaskAdjudications(taskId);
  const adjudicationZone = adjudicated.length ? (
    <SmallModalZone title={t`Adjudications`}>
      <AdjudicationRows rows={adjudicated} />
      <Button
        size="sm"
        variant="ghost"
        className="justify-self-start"
        onClick={() => void navigate({ to: "/tasks/$taskId/disagreements", params: { taskId } })}
      >
        <Trans>See them in the disagreements</Trans>
      </Button>
    </SmallModalZone>
  ) : null;
  const me = okData(useGetMe().data);
  const person = usePeople();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useScreenToast();
  const timing = useTaskRun("report", taskId, "reports");
  const [amending, setAmending] = useState(scene === "amend");
  const [signingNext, setSigningNext] = useState(false);
  const [picked, setPicked] = useState(["pdf", "decisions", "json"]);
  const [downloading, setDownloading] = useState(false);
  const downloadPicked = async () => {
    setDownloading(true);
    const kinds = exportsList.filter((item) => picked.includes(item.key));
    const saved: string[] = [];
    for (const item of kinds) {
      const name = await downloadExport(taskId, item.key);
      if (name !== null) saved.push(name);
    }
    setDownloading(false);
    toast.show(
      saved.length === kinds.length
        ? t`${plural(saved.length, "file")} saved to Downloads`
        : t`${saved.length} of ${kinds.length} files saved. Try the others again from the evaluation report.`,
    );
  };
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetSignOffSummaryQueryKey(taskId) }),
      queryClient.invalidateQueries({ queryKey: getGetReviewTaskStatesQueryKey(taskId) }),
      queryClient.invalidateQueries({ queryKey: getListReviewTasksQueryKey(projectId) }),
    ]);
  const sign = useSignOffReviewTask();
  const start = useStartEvaluationVersion();
  const signature = useSignature({
    failed: scene === "ssofail",
    email: me?.email ?? "",
    onSign: (method, done) =>
      sign.mutate(
        { taskId, data: { confirmed_with: method } },
        {
          onSuccess: () => {
            done(true);
            timing.finish();
            setSigningNext(false);
            void refresh();
            toast.show(t`Evaluation v${signingVersion} is signed. Reviewers are told.`);
          },
          onError: (error) => done(false, error),
        },
      ),
  });
  const toProject = () =>
    void navigate({ to: "/projects/$projectId", params: { projectId }, search: { tab: "tasks" } });
  const subtitle = summary?.result_set.name
    ? t`${taskName} · ${summary.result_set.name}`
    : taskName;
  const signingVersion = summary?.next_version?.version ?? summary?.version ?? 1;
  const openReport = () => void navigate({ to: "/tasks/$taskId/evaluation", params: { taskId } });
  if (!summary) {
    if (!failedToLoad(summaryQuery)) return null;
    return (
      <SmallModal
        open
        {...besideTour}
        onOpenChange={closeOn(toProject)}
        width={480}
        title={t`Sign off ${taskCode}`}
        subtitle={taskName}
        showCancel={false}
        secondaryAction={
          <Button onClick={toProject}>
            <Trans>Back to the project</Trans>
          </Button>
        }
        primaryLabel={
          <>
            <Icon name="file" />
            <Trans>Open the evaluation report</Trans>
          </>
        }
        onPrimary={openReport}
      >
        <SmallModalZone>
          {summaryQuery.error instanceof ApiError &&
          (summaryQuery.error.status === 403 || summaryQuery.error.status === 404) ? (
            <InlineError data-testid="sign-off-unavailable">
              <Trans>
                The sign-off of this task could not be opened. The evaluation report shows whether
                it is signed.
              </Trans>
            </InlineError>
          ) : (
            <LoadFailed
              title={<Trans>The sign-off could not load</Trans>}
              queries={[summaryQuery]}
            />
          )}
        </SmallModalZone>
      </SmallModal>
    );
  }
  const nameOf = (userId: string) => person(userId)?.name ?? "";

  if (summary.signature && !signingNext) {
    const signed = summary.signature;
    return (
      <>
        <SmallModal
          open={!amending}
          {...besideTour}
          onOpenChange={closeOn(toProject)}
          width={560}
          title={t`Sign off ${taskCode}`}
          subtitle={subtitle}
          hint={t`Changes after sign-off are logged, and the report marks them.`}
          showCancel={false}
          secondaryAction={
            summary.next_version ? (
              <Button onClick={() => setSigningNext(true)}>
                <Trans>Sign v{summary.next_version.version}</Trans>
              </Button>
            ) : (
              <Button onClick={() => setAmending(true)}>
                <Trans>Start v2</Trans>
              </Button>
            )
          }
          primaryLabel={
            <>
              <Icon name="file" />
              <Trans>Open the evaluation report</Trans>
            </>
          }
          onPrimary={openReport}
        >
          <SmallModalZone
            title={
              <>
                <Trans>Evaluation v{summary.version} · signed </Trans>
                <StatusTag tone="accent">
                  <Trans>Soft lock</Trans>
                </StatusTag>
              </>
            }
          >
            <KeyValueList
              rows={[
                {
                  icon: "user",
                  label: t`Signed by`,
                  value: (signed.by_user_id && nameOf(signed.by_user_id)) || t`Name not recorded`,
                },
                { icon: "calendar", label: t`When`, value: longDate(signed.at) },
                {
                  icon: "shield",
                  label: t`Checksum`,
                  value: <span className="font-mono">{signed.checksum}</span>,
                },
              ]}
            />
          </SmallModalZone>
          {adjudicationZone}
          {summary.next_version ? (
            <SmallModalZone title={t`Next version`}>
              <ChangeLine
                who={person(summary.next_version.by_user_id)}
                at={t`Just now`}
                text={
                  <>
                    <Trans>
                      <b>Evaluation v{summary.next_version.version} · draft</b>, started from v
                      {summary.version}
                    </Trans>{" "}
                    · "{summary.next_version.reason}"
                  </>
                }
              />
            </SmallModalZone>
          ) : null}
          <SmallModalZone title={t`Export`}>
            <div className="grid gap-2.5">
              {exportsList.map((item) => (
                <label
                  key={item.key}
                  className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-body-sm"
                >
                  <Checkbox
                    checked={picked.includes(item.key)}
                    onCheckedChange={(on) =>
                      setPicked((now) =>
                        on ? [...now, item.key] : now.filter((key) => key !== item.key),
                      )
                    }
                  />
                  <span className="font-medium">{item.label}</span>
                  <span className="text-fg-dim">{item.format}</span>
                </label>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <Button
                disabled={picked.length === 0}
                busy={downloading}
                onClick={() => void downloadPicked()}
              >
                <Icon name="download" />
                {picked.length ? t`Download ${plural(picked.length, "file")}` : t`Download`}
              </Button>
              {picked.length ? null : (
                <span className="text-body-sm text-fg-dim">
                  <Trans>Pick at least one file</Trans>
                </span>
              )}
              <span className="flex-1" />
              <Button
                variant="ghost"
                data-testid="sign-off-dataset"
                onClick={() => void navigate({ to: "/tasks/$taskId/dataset", params: { taskId } })}
              >
                <Icon name="database" />
                <Trans>Training dataset</Trans>
              </Button>
            </div>
          </SmallModalZone>
          {summary.changes.length ? (
            <SmallModalZone title={t`Changed after sign-off`}>
              {summary.changes.map((change) => (
                <ChangeLine
                  key={`${change.object}-${change.at}`}
                  who={person(change.by_user_id)}
                  at={shortDate(change.at)}
                  text={
                    <>
                      <b data-phi="">
                        <Trans>
                          {change.object} on {change.slide_label}
                        </Trans>
                      </b>
                      : {change.text} · "{change.reason}"
                    </>
                  }
                />
              ))}
            </SmallModalZone>
          ) : null}
        </SmallModal>
        {amending ? (
          <ReasonModal
            title={t`Start Evaluation v2`}
            subtitle={t`${taskCode} · Evaluation v${summary.version} signed ${longDate(signed.at)}`}
            whatLabel={t`What changes`}
            what={t`A new draft, Evaluation v2, copied from v1`}
            told={t`${andJoin(summary.reviewer_ids.map(nameOf))}, the reviewers of ${taskCode}`}
            label={t`Reason`}
            placeholder={t`For example, measured again on deeper levels of A1`}
            help={t`The reason goes into the report.`}
            hint={t`v1 stays readable as it was signed.`}
            primary={t`Start v2`}
            tooShort={t`Give a reason of at least 10 characters.`}
            tried={scene === "amend"}
            busy={start.isPending}
            onClose={() => setAmending(false)}
            onSubmit={(reason) =>
              start.mutate(
                { taskId, data: { reason } },
                {
                  onSuccess: () => {
                    setAmending(false);
                    void refresh();
                    toast.show(t`Evaluation v2 started from v1. v1 stays as it was signed.`);
                  },
                },
              )
            }
          />
        ) : null}
        {toast.node}
      </>
    );
  }

  const blockers = blockersOf(summary, nameOf);
  const undecided = undecidedObjects(summary);
  const busy = signature.busy || sign.isPending;
  return (
    <>
      <SmallModal
        open
        {...besideTour}
        onOpenChange={closeOn(toProject)}
        width={560}
        title={
          summary.next_version
            ? t`Sign off ${taskCode} · v${summary.next_version.version}`
            : t`Sign off ${taskCode}`
        }
        subtitle={subtitle}
        hint={
          blockers.length
            ? t`${blockers.length} thing${blockers.length === 1 ? "" : "s"} to finish first.`
            : busy
              ? t`Waiting for single sign-on…`
              : t`Reviewers are told once signed.`
        }
        cancelLabel={t`Back to disagreements`}
        onCancel={() => void navigate({ to: "/tasks/$taskId/disagreements", params: { taskId } })}
        primaryLabel={signature.label}
        primaryDisabled={blockers.length > 0}
        primaryBusy={busy}
        onPrimary={signature.run}
      >
        <SmallModalZone
          data-testid="sign-off-blockers"
          title={blockers.length ? t`Before you can sign` : t`Ready to sign`}
        >
          <ReadinessList>
            {blockers.length ? (
              blockers.map((blocker) => (
                <ReadinessRow
                  data-phi=""
                  key={blocker.key}
                  tone="warn"
                  title={blocker.title}
                  sub={blocker.sub}
                  action={
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-accent"
                      onClick={() =>
                        void navigate(
                          blocker.key === "reviews"
                            ? { to: "/team", search: { scene: "signoff" } }
                            : { to: "/tasks/$taskId/disagreements", params: { taskId } },
                        )
                      }
                    >
                      <Trans>Go to</Trans>
                    </Button>
                  }
                />
              ))
            ) : (
              <>
                <ReadinessRow
                  data-phi=""
                  tone="ok"
                  title={
                    summary.reviewer_ids.length === 1
                      ? plurals(summary.reviews.slides, {
                          one: "The slide was reviewed by the reviewer",
                          other: "All # slides reviewed by the reviewer",
                        })
                      : summary.reviewer_ids.length === 2
                        ? plurals(summary.reviews.slides, {
                            one: "The slide was reviewed by both reviewers",
                            other: "All # slides reviewed by both reviewers",
                          })
                        : plurals(summary.reviews.slides, {
                            one: "The slide was reviewed by all its reviewers",
                            other: "All # slides reviewed by all their reviewers",
                          })
                  }
                  sub={t`${summary.reviews.submitted} of ${plurals(summary.reviews.total, { one: "# review", other: "# reviews" })} submitted, ${plurals(summary.reviews.opinion_forms, { one: "# opinion form", other: "# opinion forms" })}`}
                />
                <ReadinessRow
                  data-phi=""
                  tone="ok"
                  title={plurals(summary.queue.total, {
                    one: "# disagreement resolved",
                    other: "# disagreements resolved",
                  })}
                  sub={resolvedText(summary, me?.user_id, nameOf)}
                />
                {summary.queue.left_open.length ? (
                  <ReadinessRow
                    data-phi=""
                    tone="warn"
                    title={plurals(summary.queue.left_open.length, {
                      one: "# object left open on purpose",
                      other: "# objects left open on purpose",
                    })}
                    sub={t`${summary.queue.left_open.map((row) => t`${row.object} on ${row.slide_label}`).join(", ")} · allowed, in the report`}
                  />
                ) : null}
              </>
            )}
            {undecided ? (
              <ReadinessRow
                data-phi=""
                data-testid="sign-off-undecided"
                tone="warn"
                title={t`${undecided.undecided} of ${plurals(undecided.total, { one: "# object", other: "# objects" })} not decided by any reviewer`}
                sub={t`They do not block signing and stay out of the training data`}
              />
            ) : null}
            {summary.open_threads.total ? (
              <ReadinessRow
                data-phi=""
                tone="warn"
                title={t`${plural(summary.open_threads.total, "thread")} still open`}
                sub={t`${summary.open_threads.slides.map((row) => t`${row.count} on ${row.slide_label}`).join(", ")} · they do not block signing, the report lists them`}
              />
            ) : null}
            <ReadinessRow
              data-phi=""
              tone="ok"
              title={t`Result set and IDs fixed`}
              sub={t`${summary.result_set.name}, ${plurals(summary.result_set.objects, { one: "# object", other: "# objects" })}, plus ${summary.result_set.added} added by a reviewer`}
            />
          </ReadinessList>
        </SmallModalZone>
        <SmallModalZone title={t`Results`}>
          <MetricTiles
            variant="panel"
            data-testid="sign-off-metrics"
            tiles={
              evaluation
                ? headlineTiles(
                    evaluation,
                    evaluation.ai_result === false ? personMetrics : undefined,
                  )
                : []
            }
          />
        </SmallModalZone>
        {adjudicationZone}
        <SmallModalZone title={t`What signing does`}>
          <p className="m-0 text-body-sm leading-[1.5] text-fg">
            <Trans>
              It freezes <b>Evaluation v{summary.version}</b>: the result set, every decision, edit,
              comment and opinion, and the IDs, with a checksum. You can still change things
              afterwards. Each change is logged with a reason and the report shows it.
            </Trans>
          </p>
        </SmallModalZone>
        {busy || blockers.length ? null : signature.zone}
      </SmallModal>
      {toast.node}
    </>
  );
}

function ChangeLine({
  who,
  at,
  text,
}: {
  who: ReturnType<ReturnType<typeof usePeople>>;
  at: string;
  text: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 text-body-sm">
      <Person {...personProp(who)} size={20} />
      <span>{text}</span>
      <small className="text-caption text-fg-dim">{at}</small>
    </div>
  );
}

function blockersOf(summary: SignOffSummary, nameOf: (userId: string) => string) {
  const list: { key: string; title: string; sub: string }[] = [];
  const pending = summary.reviews.total - summary.reviews.submitted;
  if (pending > 0) {
    list.push({
      key: "reviews",
      title: plurals(pending, {
        one: "# review not submitted",
        other: "# reviews not submitted",
      }),
      sub: andJoin(
        summary.reviews.behind.map(
          (row) => t`${nameOf(row.user_id)} has ${plural(row.slides_left, "slide")} left`,
        ),
      ),
    });
  }
  const open = summary.queue.total - summary.queue.resolved;
  if (open > 0) {
    const waiting = summary.queue.with_adjudicator
      .map((row) => t`${row.count} with ${nameOf(row.user_id)}`)
      .join(", ");
    list.push({
      key: "queue",
      title: plurals(open, {
        one: "# disagreement not resolved",
        other: "# disagreements not resolved",
      }),
      sub: t`${summary.queue.resolved} of ${summary.queue.total} resolved so far${waiting ? `, ${waiting}` : ""}`,
    });
  }
  return list;
}

function resolvedText(
  summary: SignOffSummary,
  myUserId: string | undefined,
  nameOf: (userId: string) => string,
) {
  return resolvedParts(summary.queue, myUserId)
    .map((part) =>
      part.kind === "you"
        ? t`${part.count} by you`
        : part.kind === "person"
          ? t`${part.count} by ${nameOf(part.userId)}`
          : t`${part.count} left open`,
    )
    .join(", ");
}
