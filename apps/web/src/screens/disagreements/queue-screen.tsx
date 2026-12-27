import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  clearQueuedOutline,
  type DisagreementQueue,
  getGetDisagreementQueueQueryKey,
  type OutlineDraft,
  type QueuedObjectUpdate,
  type QueueRow,
  type SettledOutline,
  sendToAdjudicator,
  settleQueuedOutline,
  updateQueuedObject,
  useGetDisagreementQueue,
  useGetMe,
  useGetProject,
  useGetReviewTask,
  useGetSignOffSummary,
  useListProjectClasses,
  useNudgeReviewer,
} from "@parfocal/api-client";
import type { LinkRenderer } from "@parfocal/ui/components/app-shell";
import { Banner, InlineState } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { KeyValueList } from "@parfocal/ui/components/connect-model";
import type { ProjectClass } from "@parfocal/ui/components/decision-buttons";
import { DecisionButtons } from "@parfocal/ui/components/decision-buttons";
import {
  EvidenceList,
  EvidenceRow,
  QueueRow as QueueRowView,
  QueueTable,
  QuotedNote,
} from "@parfocal/ui/components/disagreements";
import { Breadcrumbs } from "@parfocal/ui/components/flow-page";
import { Icon } from "@parfocal/ui/components/icon";
import { PageTitle } from "@parfocal/ui/components/page-header";
import { Person } from "@parfocal/ui/components/person";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { ObjectIdTag, StatusTag } from "@parfocal/ui/components/tag";
import { NudgeModal } from "@parfocal/ui/components/team";
import { TextLink, textLinkClass } from "@parfocal/ui/components/text-link";
import { Textarea } from "@parfocal/ui/components/textarea";
import { Zone } from "@parfocal/ui/components/zone";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { destinations } from "../../shell/destinations.ts";
import { useRouterLink } from "../../shell/router-link.tsx";
import { useReviewConfidence } from "../../viewer/use-score-hidden.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { personProp, usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { useScreenToast } from "../project/screen-toast.tsx";
import { refusalCodeOf } from "../refusals.ts";
import { AiClaimAnswer, ClassBadge } from "../review/ai-claim.tsx";
import { type ReviewStyle, toReviewStyle } from "../review/decision-mapping.ts";
import { aiClaimOf, answersOf } from "../review/decision-style.ts";
import { fromMentionTokens } from "../review/mention-picking.ts";
import { ViewerLink } from "../viewer-links.tsx";
import { DisagreementStage } from "./disagreement-stage.tsx";
import { NotSavedBanner, signOffReadsOf, useOptimisticQueue } from "./optimistic-saves.tsx";
import { type SettledShape, useOutlineDrawing } from "./outline-drawing.ts";
import { OutlineSettle } from "./outline-settle.tsx";
import { queuedCleared, queuedSent, queuedSettled, queuedUpdate } from "./queue-patches.ts";
import { RegroupedLines } from "./regrouped-lines.tsx";
import { reviewerOutlines, settledShape, settledStageOutline } from "./reviewer-outlines.ts";
import { SendToAdjudicatorModal } from "./send-modal.tsx";
import {
  allClosed,
  answerTone,
  canSend,
  countOf,
  drawerOf,
  drawnText,
  filterCounts,
  filterRows,
  isClosed,
  nextOpen,
  type QueueFilter,
  rowCode,
  rowLabel,
  rowTag,
  styledText,
  styledWord,
} from "./text.ts";

type SendDraft = { keys: string[]; excluded: string[] };

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

export function QueueScreen({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const confidence = useReviewConfidence();

  const queueQuery = useGetDisagreementQueue(taskId);
  const taskQuery = useGetReviewTask(taskId);
  const queue = okData(queueQuery.data);
  const summary = okData(useGetSignOffSummary(taskId).data);
  const task = okData(taskQuery.data);
  const project = okData(
    useGetProject(task?.project_id ?? "", { query: { enabled: Boolean(task) } }).data,
  );
  const classList = okData(
    useListProjectClasses(task?.project_id ?? "", { query: { enabled: Boolean(task) } }).data,
  );
  const style = toReviewStyle(task?.decision);
  const classes = (classList ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    color: item.colour,
  }));
  const alone = task?.reviewer_count === 1;
  const many = (task?.reviewer_count ?? 2) > 2;
  const look = { style, classes, reviewers: task?.reviewer_count };
  const person = usePeople();
  const nameOf = (userId: string | null | undefined) => person(userId)?.name;
  const renderLink = useRouterLink();
  const me = okData(useGetMe().data);
  const navigate = useNavigate();
  const toast = useScreenToast();
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [send, setSend] = useState<SendDraft | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [nudging, setNudging] = useState<{ userId: string; message: string } | null>(null);
  const { queue: saves, status: saveStatus } = useOptimisticQueue<DisagreementQueue>(
    getGetDisagreementQueueQueryKey(taskId),
    signOffReadsOf(taskId),
  );
  const nudge = useNudgeReviewer();
  const by = me?.user_id ?? "";
  const update = (slideId: string, object: string, data: QueuedObjectUpdate) => {
    const at = new Date().toISOString();
    void saves.push({
      patch: (queue) => queuedUpdate(queue, { slideId, object }, data, by, at),
      send: () => updateQueuedObject(taskId, slideId, object, data),
    });
  };
  const settleSave = (target: QueueRow, data: OutlineDraft) => {
    const at = new Date().toISOString();
    const where = { slideId: target.slide_id, object: target.object };
    void saves.push({
      patch: (queue) => queuedSettled(queue, where, data, by, at),
      send: () => settleQueuedOutline(taskId, target.slide_id, target.object, data),
    });
  };
  const clearSave = (target: QueueRow) => {
    const where = { slideId: target.slide_id, object: target.object };
    void saves.push({
      patch: (queue) => queuedCleared(queue, where),
      send: () => clearQueuedOutline(taskId, target.slide_id, target.object),
    });
  };
  const drawing = useOutlineDrawing();
  const rows = queue?.rows ?? [];
  const drawnOnly = queue?.ai_result === false;
  const row =
    rows.find((candidate) => candidate.key === selectedKey) ??
    rows.find((candidate) => !isClosed(candidate)) ??
    rows[0];
  const outlines = useMemo(() => (row ? reviewerOutlines(row) : []), [row]);
  const stageOutlines = useMemo(
    () => settledStageOutline(outlines, row?.object ?? "", row?.settled_outline),
    [outlines, row?.object, row?.settled_outline],
  );
  const outlineSettles =
    row !== undefined && !["with-adjudicator", "adjudicated", "look-again"].includes(row.state);
  const overlapShare =
    row?.outline_overlap === null || row?.outline_overlap === undefined
      ? null
      : Math.round(row.outline_overlap * 100);
  const locked = queue?.locked ?? null;
  const reviewerIds = [...new Set(rows.flatMap((item) => item.answers.map((a) => a.user_id)))];
  const taskCode = task?.code ?? "RT-14";

  const select = (key: string) => {
    setSelectedKey(key);
    drawing.stop();
  };

  const restoreOutline = (target: QueueRow, before: SettledOutline | null | undefined) => {
    if (!before) {
      clearSave(target);
      return;
    }
    settleSave(
      target,
      before.from_user_id
        ? { from_user_id: before.from_user_id }
        : { geometry: settledShape(before) },
    );
  };

  const settle = (target: QueueRow, data: OutlineDraft, message: string) => {
    const before = target.settled_outline;
    settleSave(target, data);
    toast.show(message, () => restoreOutline(target, before));
  };

  const settleDrawn = (target: QueueRow) => (geometry: SettledShape) =>
    settle(target, { geometry }, t`New outline settled for ${rowLabel(target)}`);

  const decide = (target: QueueRow, raw: string) => {
    const note = notes[target.key]?.trim() || null;
    update(target.slide_id, target.object, {
      action: "decide",
      raw,
      counts_as: countOf(style, raw, target.ai.class_name),
      note,
    });
    const next = nextOpen(rows, target);
    if (next) select(next.key);
    setExpanded(false);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && expanded && !typing(event.target) && !send && !nudging) {
        if (drawing.drawingKey !== null) return;
        setExpanded(false);
        return;
      }
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (send || nudging || locked || !row || picking) return;
      if (drawing.drawingKey !== null) return;
      if (row.state === "with-adjudicator" || row.state === "adjudicated") return;
      const raw = answersOf(style, classes, { class_name: row.ai.class_name }).find(
        (item) => item.key.toLowerCase() === event.key.toLowerCase(),
      )?.raw;
      if (raw !== undefined) {
        event.preventDefault();
        decide(row, raw);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const bigView = expanded && !locked && row !== undefined;
  const counts = filterCounts(rows);
  const shown = filterRows(rows, filter);
  const resolved = rows.filter((item) =>
    ["decided", "left-open", "adjudicated"].includes(item.state),
  ).length;
  const resolvedSlides = [
    ...new Set(
      rows
        .filter((item) => ["decided", "left-open", "adjudicated"].includes(item.state))
        .map((item) => item.slide_id),
    ),
  ].join(" ");
  const withAdjudicator = rows.filter((item) => item.state === "with-adjudicator").length;
  const everyClosed = allClosed(rows);
  const lockedName = nameOf(locked?.user_id) ?? "A reviewer";
  const sub = locked
    ? locked.slides_left === 1
      ? t`The queue opens when every reviewer has submitted. ${lockedName} has 1 slide left.`
      : t`The queue opens when every reviewer has submitted. ${lockedName} has ${locked.slides_left} slides left.`
    : queue === undefined
      ? (task?.name ?? "")
      : t`${task?.name ?? ""} · ${plural(rows.length - resolved, { one: "# object needs", other: "# objects need" })} a decision out of ${queue.total_objects} · ${resolved} resolved${withAdjudicator ? t` · ${withAdjudicator} with the adjudicator` : ""}`;
  const checkedRows = rows.filter((item) => checked.includes(item.key));

  const sendObjects = (keys: string[], adjudicatorId: string, note: string | null) => {
    const picked = rows.filter((item) => keys.includes(item.key));
    const draft = {
      adjudicator_user_id: adjudicatorId,
      note,
      objects: picked.map((item) => ({ slide_id: item.slide_id, object: item.object })),
    };
    void saves.push({
      patch: (queue) =>
        queuedSent(
          queue,
          picked.map((item) => ({ slideId: item.slide_id, object: item.object })),
          adjudicatorId,
          note,
        ),
      send: () => sendToAdjudicator(taskId, draft),
    });
    setChecked([]);
    setPicking(false);
    setSend(null);
    toast.show(
      t`${picked.length} object${picked.length === 1 ? "" : "s"} sent to ${nameOf(adjudicatorId) ?? "the adjudicator"}`,
    );
  };

  if (refusalCodeOf(queueQuery.error) === "disagreements-hidden") {
    return (
      <main className="p-8">
        <InlineState
          icon="lock"
          className="max-w-2xl"
          title={<Trans>Reviewers do not see the disagreements</Trans>}
          action={
            <Button onClick={() => void navigate({ to: destinations.myWork() })}>
              <Trans>Back to My work</Trans>
            </Button>
          }
        >
          <Trans>
            The researcher who runs this task settles them. Your own answers stay as you gave them.
          </Trans>
        </InlineState>
      </main>
    );
  }
  if ([queueQuery, taskQuery].some(failedToLoad)) {
    return (
      <main className="p-8">
        <LoadFailed
          title={<Trans>The disagreements could not load</Trans>}
          queries={[queueQuery, taskQuery]}
        />
      </main>
    );
  }
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-(--density-flow-gap) overflow-auto px-7 pt-5 pb-5">
      <NotSavedBanner failed={saveStatus.failed} onRetry={saves.retry} onDismiss={saves.discard} />
      <header className="flex items-end justify-between gap-4">
        <div className="grid gap-1">
          <Breadcrumbs
            renderLink={renderLink}
            items={[
              { label: t`My work`, href: destinations.myWork() },
              {
                label: project?.name ?? t`Project`,
                ...(task ? { href: destinations.project(task.project_id) } : {}),
              },
              {
                label: `${taskCode} · ${task?.name.split(" · ")[0] ?? ""}`,
                ...(task ? { href: `${destinations.project(task.project_id)}?tab=tasks` } : {}),
              },
              { label: t`Disagreements` },
            ]}
          />
          <PageTitle>
            <Trans>Disagreements in {taskCode}</Trans>
          </PageTitle>
          <p className="m-0 flex items-center gap-1.5 text-body-sm text-fg-dim">
            {locked ? <Icon name="lock" /> : null}
            {sub}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {locked ? (
            <Button
              variant="primary"
              onClick={() =>
                setNudging({
                  userId: locked.user_id,
                  message: t`Hi ${lockedName.split(" ")[0]}, ${taskCode} is waiting on your last ${locked.slides_left} slides before its disagreements can be decided. Could you fit them in this week?`,
                })
              }
            >
              <Icon name="bell" />
              <Trans>Nudge {lockedName.split(" ")[0]}</Trans>
            </Button>
          ) : (
            <Button
              variant={everyClosed ? "primary" : "default"}
              title={
                everyClosed
                  ? t`Every object is decided, left open or with the adjudicator`
                  : t`Sign-off lists what is still open`
              }
              onClick={() => void navigate({ to: "/tasks/$taskId/sign-off", params: { taskId } })}
            >
              <Trans>Go to sign-off</Trans>
            </Button>
          )}
        </div>
      </header>
      <div
        data-testid="queue-body"
        data-resolved-slides={resolvedSlides}
        data-expanded={bigView || undefined}
        className={
          bigView
            ? "fixed inset-0 z-40 grid min-h-0 grid-cols-[minmax(0,1fr)_320px] items-stretch gap-5 overflow-hidden bg-surf-page p-5"
            : "grid min-h-0 grid-cols-[320px_minmax(0,1fr)_minmax(300px,300px)] items-start gap-5 max-[1179px]:grid-cols-[240px_minmax(0,1fr)] max-[1179px]:[&>*:first-child]:row-span-2 max-[1179px]:[&>*:last-child]:col-start-2"
        }
      >
        <section aria-label={t`Queued objects`} className={bigView ? "hidden" : "grid gap-1"}>
          <SegmentedControl
            aria-label={t`Show`}
            wrap
            className="mb-2"
            value={filter}
            disabled={Boolean(locked)}
            onValueChange={(value) => setFilter(value as QueueFilter)}
            options={[
              { value: "all", label: `All ${counts.all}` },
              { value: "rev", label: t`Reviewers differ ${counts.rev}` },
              {
                value: "ai",
                label: drawnOnly
                  ? alone
                    ? t`Reviewer vs drawer ${counts.ai}`
                    : many
                      ? t`All vs drawer ${counts.ai}`
                      : t`Both vs drawer ${counts.ai}`
                  : alone
                    ? t`Reviewer vs AI ${counts.ai}`
                    : many
                      ? t`All vs AI ${counts.ai}`
                      : t`Both vs AI ${counts.ai}`,
              },
            ]}
          />
          <div className="mb-1 flex justify-end">
            <Button
              size="sm"
              aria-pressed={picking}
              disabled={Boolean(locked) || picking || !rows.some(canSend)}
              onClick={() => setPicking(true)}
            >
              <Icon name="user" />
              <Trans>Send several</Trans>
            </Button>
          </div>
          <QueueTable aria-label={t`Queued objects`}>
            {shown.map((item) => {
              const tag = rowTag(item, nameOf, look);
              return (
                <QueueRowView
                  key={item.key}
                  object={rowCode(item)}
                  slide={item.slide_label}
                  tag={tag.label}
                  tone={tag.tone}
                  locked={Boolean(locked)}
                  selected={!locked && item.key === row?.key}
                  done={isClosed(item)}
                  picking={picking}
                  checkable={canSend(item)}
                  checked={checked.includes(item.key)}
                  onSelect={() => select(item.key)}
                  viewerLink={
                    task ? (
                      <ViewerLink
                        target={{
                          projectId: task.project_id,
                          slideId: item.slide_id,
                          taskId,
                          object: item.object,
                        }}
                        label={t`Open ${item.object} in the full viewer`}
                      />
                    ) : null
                  }
                  onCheckedChange={(on) =>
                    setChecked((now) =>
                      on ? [...now, item.key] : now.filter((key) => key !== item.key),
                    )
                  }
                />
              );
            })}
          </QueueTable>
        </section>
        {locked ? (
          <section className="col-span-2 grid min-h-60 place-items-center rounded-zone bg-surf-panel p-8 text-center">
            <InlineState
              icon="lock"
              className="text-left"
              title={<Trans>Nothing to decide yet</Trans>}
            >
              {alone ? (
                <Trans>Decisions open here once the review is in.</Trans>
              ) : (
                <Trans>Decisions open here once every review is in.</Trans>
              )}
            </InlineState>
          </section>
        ) : row ? (
          <>
            <section
              aria-label={t`Evidence for ${rowLabel(row)}`}
              className={
                bigView
                  ? "grid min-h-0 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-auto"
                  : "grid grid-cols-[minmax(0,1fr)] gap-3"
              }
            >
              <div
                className={`relative flex overflow-hidden rounded-zone bg-canvas ${bigView ? "h-[max(420px,70vh)] shrink-0" : "h-[360px]"}`}
              >
                <Button
                  data-theme="dark"
                  size="sm"
                  data-testid="queue-expand"
                  aria-pressed={bigView}
                  title={bigView ? t`Back to the queue` : t`Open the slide bigger`}
                  className="absolute top-3 right-3 z-30"
                  onClick={() => setExpanded(!bigView)}
                >
                  <Icon name={bigView ? "back" : "expand"} />
                  {bigView ? <Trans>Back to the queue</Trans> : <Trans>Expand</Trans>}
                </Button>
                <DisagreementStage
                  taskId={taskId}
                  slideId={row.slide_id}
                  object={row.object}
                  outlines={stageOutlines}
                  draw={
                    outlineSettles
                      ? drawing.stageDraw(row.key, row.settled_outline, settleDrawn(row))
                      : null
                  }
                  className="h-full"
                />
              </div>
              {row.outline_differs ? (
                <Zone
                  aria-label={t`Outlines of ${rowLabel(row)}`}
                  data-testid="outline-legend"
                  className="gap-1.5 px-3 py-2 text-body-sm"
                >
                  <b className="flex items-center gap-2 font-semibold">
                    <StatusTag tone="warn">
                      <Trans>outline differs</Trans>
                    </StatusTag>
                    {overlapShare === null ? null : (
                      <small className="text-caption text-fg-dim">
                        <Trans>{overlapShare}% overlap</Trans>
                      </small>
                    )}
                  </b>
                  {outlines.map((entry) => (
                    <span key={entry.id} className="flex items-center gap-2">
                      <span
                        aria-hidden
                        className="inline-block h-0.5 w-5 rounded-full"
                        style={{ backgroundColor: entry.hex }}
                      />
                      <Person {...personProp(person(entry.userId))} size={20} />
                    </span>
                  ))}
                  {outlines.length ? (
                    <small className="text-caption text-fg-dim">
                      {row.drawn ? (
                        <Trans>Each reviewer's outline is drawn over the original one.</Trans>
                      ) : (
                        <Trans>Each reviewer's outline is drawn over the AI one.</Trans>
                      )}
                    </small>
                  ) : null}
                  <RegroupedLines
                    object={row.object}
                    drawn={row.drawn ?? false}
                    made={(row.regrouped ?? []).map((made) => ({
                      ...made,
                      who: nameOf(made.user_id) ?? t`A reviewer`,
                    }))}
                  />
                </Zone>
              ) : null}
              {outlineSettles ? (
                <OutlineSettle
                  drawn={row.drawn ?? false}
                  choices={outlines.map((entry) => ({
                    key: entry.userId,
                    hex: entry.hex,
                    label: <Person {...personProp(person(entry.userId))} size={20} />,
                  }))}
                  settledFrom={
                    row.settled_outline ? (row.settled_outline.from_user_id ?? null) : undefined
                  }
                  drawing={drawing}
                  active={drawing.drawingKey === row.key}
                  canCopy
                  busy={false}
                  onOriginal={
                    row.regrouped?.length
                      ? () =>
                          settle(
                            row,
                            { ai: true },
                            t`Original outline settled for ${rowLabel(row)}`,
                          )
                      : undefined
                  }
                  onPick={(userId) =>
                    settle(
                      row,
                      { from_user_id: userId },
                      t`Outline of ${nameOf(userId) ?? ""} settled for ${rowLabel(row)}`,
                    )
                  }
                  onDraw={(how) => drawing.start(row.key, how)}
                  onDone={() => drawing.commit(settleDrawn(row))}
                />
              ) : null}
              <EvidenceList>
                {row.drawn ? (
                  <EvidenceRow icon="pen" title={drawnText(row, nameOf)}>
                    <ClassBadge name={row.ai.class_name} classes={classes} />
                  </EvidenceRow>
                ) : (
                  <EvidenceRow
                    icon="smart"
                    title={summary?.result_set.name ? t`AI · ${summary.result_set.name}` : t`AI`}
                  >
                    <AiClaimAnswer claim={aiClaimOf(row.ai, confidence)} classes={classes} />
                  </EvidenceRow>
                )}
                {row.answers.map((answer) => (
                  <EvidenceRow
                    key={answer.user_id}
                    title={<Person {...personProp(person(answer.user_id))} size={20} />}
                  >
                    {row.state === "look-again" ? (
                      <StatusTag tone="accent">
                        <Trans>open again</Trans>
                      </StatusTag>
                    ) : (
                      <>
                        <StatusTag tone={answerTone[countOf(style, answer.raw, row.ai.class_name)]}>
                          {styledText(style, answer, classes, row.ai.class_name)}
                        </StatusTag>
                        {outlines.some((entry) => entry.userId === answer.user_id) ? (
                          <StatusTag tone="accent" data-testid="answer-redrawn">
                            <Trans>redrew the outline</Trans>
                          </StatusTag>
                        ) : null}
                        {answer.retyped_to ? (
                          <StatusTag tone="accent" data-testid="answer-retyped">
                            <Trans>retyped to {answer.retyped_to}</Trans>
                          </StatusTag>
                        ) : null}
                        {answer.note ? (
                          <QuotedNote>
                            {fromMentionTokens(answer.note, (userId) => person(userId)?.name)}
                          </QuotedNote>
                        ) : null}
                      </>
                    )}
                  </EvidenceRow>
                ))}
                <EvidenceRow icon="check" title={t`Decision`}>
                  {row.decision ? (
                    <>
                      {row.decision.kept_type ? (
                        <StatusTag tone={answerTone.disagree} data-testid="decision-kept-type">
                          <Trans>Kept with the reviewer's type, {row.decision.kept_type}</Trans>
                        </StatusTag>
                      ) : (
                        <StatusTag
                          tone={answerTone[countOf(style, row.decision.raw, row.ai.class_name)]}
                        >
                          {styledWord(style, row.decision.raw, classes, row.ai.class_name)}
                        </StatusTag>
                      )}
                      {row.state === "adjudicated" ? (
                        <small className="text-caption text-fg-dim">
                          <Trans>{nameOf(row.decision.by_user_id)}, adjudicator</Trans>
                        </small>
                      ) : row.decision.note ? (
                        <QuotedNote>{row.decision.note}</QuotedNote>
                      ) : null}
                    </>
                  ) : (
                    <span className="whitespace-nowrap text-fg-dim">
                      <Trans>Not decided yet</Trans>
                    </span>
                  )}
                </EvidenceRow>
              </EvidenceList>
            </section>
            <aside
              aria-label={t`Decide`}
              className={`min-w-0 rounded-zone bg-surf-panel p-4 ${bigView ? "min-h-0 overflow-auto" : ""}`}
            >
              <DecidePanel
                row={row}
                rows={rows}
                look={look}
                note={notes[row.key] ?? row.decision?.note ?? ""}
                nameOf={nameOf}
                person={person}
                adjudicateHref={
                  row.state === "with-adjudicator" && row.adjudicator?.user_id === me?.user_id
                    ? destinations.adjudicate(taskId)
                    : null
                }
                renderLink={renderLink}
                onNote={(text) => setNotes((now) => ({ ...now, [row.key]: text }))}
                onDecide={(raw) => decide(row, raw)}
                onKeepType={(className) => {
                  update(row.slide_id, row.object, {
                    action: "keep-type",
                    raw: className,
                    note: notes[row.key]?.trim() || null,
                  });
                  const next = nextOpen(rows, row);
                  if (next) select(next.key);
                  setExpanded(false);
                }}
                drawing={drawing.drawingKey === row.key}
                onLeaveOpen={() => {
                  update(row.slide_id, row.object, {
                    action: "leave-open",
                    note: notes[row.key]?.trim() || null,
                  });
                  toast.show(t`${rowLabel(row)} is left open. Sign-off counts it on purpose.`);
                }}
                onSend={(keys, excluded) => setSend({ keys, excluded })}
                onLookAgain={() => {
                  update(row.slide_id, row.object, { action: "look-again" });
                  toast.show(
                    alone
                      ? t`The reviewer has ${row.object} open again`
                      : t`The reviewers have ${row.object} open again`,
                  );
                }}
                onKeep={() => update(row.slide_id, row.object, { action: "keep-decisions" })}
                reviewerIds={reviewerIds}
              />
            </aside>
          </>
        ) : null}
      </div>
      {picking ? (
        <section
          aria-label={t`Send several`}
          className="sticky bottom-0 z-30 flex flex-wrap items-center justify-between gap-3 rounded-zone bg-surf-panel p-3 shadow-lg"
        >
          <div className="grid gap-0.5">
            <b className="text-body font-semibold">
              <Trans>{checkedRows.length} picked</Trans>
            </b>
            <p className="m-0 text-body-sm text-fg-dim">
              <Trans>
                The reviewers of {taskCode} cannot be picked. The adjudicator sees them as Reviewer
                A and Reviewer B.
              </Trans>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setPicking(false);
                setChecked([]);
              }}
            >
              <Trans>Cancel</Trans>
            </Button>
            <Button
              variant="primary"
              data-tour="queue-send"
              disabled={checkedRows.length === 0}
              onClick={() => setSend({ keys: checked, excluded: reviewerIds })}
            >
              <Icon name="user" />
              <Trans>Send to an adjudicator</Trans>
            </Button>
          </div>
        </section>
      ) : null}
      {send ? (
        <SendToAdjudicatorModal
          labels={rows.filter((item) => send.keys.includes(item.key)).map(rowLabel)}
          taskCode={taskCode}
          excluded={[...reviewerIds, ...send.excluded]}
          onClose={() => setSend(null)}
          sending={false}
          onSend={(adjudicatorId, note) => sendObjects(send.keys, adjudicatorId, note)}
        />
      ) : null}
      {nudging && person(nudging.userId) ? (
        <NudgeModal
          open
          onOpenChange={(open) => {
            if (!open) setNudging(null);
          }}
          subtitle={`${taskCode} · ${task?.name ?? ""}`}
          person={person(nudging.userId) ?? { name: "", initials: "", color: "" }}
          done={(task?.slide_count ?? 12) - (locked?.slides_left ?? 0)}
          of={task?.slide_count ?? 12}
          message={nudging.message}
          onMessageChange={(message) => setNudging({ ...nudging, message })}
          sending={nudge.isPending}
          onSend={() => {
            nudge.mutate(
              {
                taskId,
                data: { user_id: nudging.userId, message: nudging.message },
              },
              {
                onSuccess: () => {
                  setNudging(null);
                  toast.show(t`Nudge sent to ${nameOf(nudging.userId) ?? "the reviewer"}`);
                },
              },
            );
          }}
        />
      ) : null}
      {toast.node}
    </main>
  );
}

type DecidePanelProps = {
  row: QueueRow;
  rows: QueueRow[];
  look: { style: ReviewStyle; classes: ProjectClass[]; reviewers?: number | undefined };
  note: string;
  reviewerIds: string[];
  nameOf: (userId: string | null | undefined) => string | undefined;
  person: ReturnType<typeof usePeople>;
  adjudicateHref: string | null;
  renderLink: LinkRenderer;
  onNote: (text: string) => void;
  onDecide: (raw: string) => void;
  onKeepType: (className: string) => void;
  drawing: boolean;
  onLeaveOpen: () => void;
  onSend: (keys: string[], excluded: string[]) => void;
  onLookAgain: () => void;
  onKeep: () => void;
};

function FittedObjectTag({ label }: { label: string }) {
  return (
    <ObjectIdTag title={label} className="min-w-0 shrink" data-phi="">
      <span className="truncate">{label}</span>
    </ObjectIdTag>
  );
}

function DecidePanel({
  row,
  rows,
  look,
  note,
  reviewerIds,
  nameOf,
  person,
  adjudicateHref,
  renderLink,
  onNote,
  onDecide,
  onKeepType,
  drawing,
  onLeaveOpen,
  onSend,
  onLookAgain,
  onKeep,
}: DecidePanelProps) {
  const { t } = useLingui();

  const tag = rowTag(row, nameOf, look);
  const label = rowLabel(row);
  const head = (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
      <b className="flex max-w-full min-w-0 items-center gap-2 text-body font-semibold">
        <Trans>Decide</Trans> <FittedObjectTag label={label} />
      </b>
      <StatusTag tone={tag.tone}>{tag.label}</StatusTag>
    </div>
  );
  if (row.state === "look-again") {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {head}
        <p className="m-0 text-body-sm text-fg-dim">
          {look.reviewers === 1 ? (
            <Trans>
              The reviewer has {row.object} open again with your note. It comes back here when they
              decide.
            </Trans>
          ) : (
            <Trans>
              The reviewers have {row.object} open again with your note. It comes back here when
              they decide.
            </Trans>
          )}
        </p>
      </div>
    );
  }
  if (row.state === "with-adjudicator") {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {head}
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>
            {nameOf(row.adjudicator?.user_id)} decides {row.object}. Her decision shows here next to
            the reviewers' answers.
          </Trans>
        </p>
        {adjudicateHref
          ? renderLink({
              href: adjudicateHref,
              className: textLinkClass(),
              children: (
                <>
                  <Icon name="check" />
                  <Trans>Decide {row.object} as the adjudicator</Trans>
                </>
              ),
            })
          : null}
      </div>
    );
  }
  if (row.state === "adjudicated" && row.decision) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {head}
        <KeyValueList
          tight
          rows={[
            { icon: "user", label: t`Decided by`, value: nameOf(row.decision.by_user_id) ?? "" },
            {
              icon: "check",
              label: t`Decision`,
              value: styledWord(look.style, row.decision.raw, look.classes, row.ai.class_name),
            },
            {
              icon: "clock",
              label: t`When`,
              value: new Date(row.decision.at).toLocaleString("en-GB", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
            },
          ]}
        />
      </div>
    );
  }
  const disagreeing = row.answers
    .filter((answer) => answer.raw === "disagree")
    .map((answer) => nameOf(answer.user_id) ?? "");
  const disagreeNote = disagreeing.length
    ? t` Disagree goes with ${disagreeing.length === 2 && look.reviewers === 2 ? "both reviewers" : disagreeing.join(", ")}, and ${row.object} leaves the training data.`
    : "";
  const drawer = drawerOf(row, nameOf);
  const mapping = row.drawn
    ? t`Agree keeps the outline ${drawer} drew.${disagreeNote}`
    : t`Agree keeps the AI's call.${disagreeNote}`;
  const declinedKeys = rows.filter((item) => item.state === "declined").map((item) => item.key);
  const retypes = [
    ...new Set(row.answers.flatMap((answer) => (answer.retyped_to ? [answer.retyped_to] : []))),
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {head}
      {row.edited ? (
        <Banner tone="warn" inline role="status" className="items-start [&>svg]:mt-0.5">
          <span className="block">
            <Trans>
              {row.object} was redrawn by {nameOf(row.edited.by_user_id)} on{" "}
            </Trans>
            {new Date(`${row.edited.on}T12:00:00`).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
            })}
            {look.reviewers === 1 ? (
              <Trans>, after the reviewer decided. The decision is about the old outline.</Trans>
            ) : (
              <Trans>
                , after the reviewers decided. Their decisions are about the old outline.
              </Trans>
            )}
          </span>
          <span className="mt-2.5 flex flex-wrap gap-2">
            <Button onClick={onLookAgain}>
              {look.reviewers === 1 ? (
                <Trans>Ask the reviewer to look again</Trans>
              ) : (
                <Trans>Ask them to look again</Trans>
              )}
            </Button>
            <Button variant="ghost" onClick={onKeep}>
              <Trans>Keep the decisions</Trans>
            </Button>
          </span>
        </Banner>
      ) : null}
      <DecisionButtons
        decisionStyle={look.style.kind}
        classes={look.classes}
        aiClass={row.ai.class_name}
        range={{ agreeFrom: look.style.agreeFrom, disagreeTo: look.style.disagreeTo }}
        label={t`Your decision on ${row.object}`}
        value={row.state === "decided" ? row.decision?.raw : undefined}
        onValueChange={onDecide}
        disabled={drawing}
      />
      {canSend(row) ? (
        <Button className="justify-self-start" onClick={() => onSend([row.key], reviewerIds)}>
          <Icon name="user" />
          <Trans>Ask an adjudicator</Trans>
        </Button>
      ) : null}
      {retypes.length ? (
        <div className="flex flex-wrap gap-2">
          {retypes.map((className) => (
            <Button
              key={className}
              data-testid="queue-keep-type"
              aria-pressed={row.decision?.kept_type === className}
              disabled={drawing}
              onClick={() => onKeepType(className)}
            >
              {retypes.length === 1 ? (
                <Trans>Keep with the reviewer's type</Trans>
              ) : (
                <Trans>Keep as {className}</Trans>
              )}
            </Button>
          ))}
        </div>
      ) : null}
      {look.style.kind === "agree" ? (
        <p data-testid="queue-mapping" className="m-0 text-body-sm text-fg-dim">
          {mapping}
        </p>
      ) : null}
      {(row.outlines ?? []).length || row.settled_outline || retypes.length ? (
        <p data-testid="queue-training-note" className="m-0 text-body-sm text-fg-dim">
          <Trans>
            In the training data, Disagree removes {row.object}, a settled outline included. Agree
            keeps the settled outline, or else the edits of the reviewers who agreed.
          </Trans>
          {retypes.length && row.drawn ? (
            <Trans>
              {" "}
              Keep with the reviewer's type keeps the settled outline, or else the one {drawer}{" "}
              drew, with the reviewer's type, and counts {row.object} as edited.
            </Trans>
          ) : retypes.length ? (
            <Trans>
              {" "}
              Keep with the reviewer's type keeps the settled outline, or else the AI's, with the
              reviewer's type, and counts {row.object} as edited.
            </Trans>
          ) : null}
        </p>
      ) : null}
      {row.state === "declined" && row.adjudicator ? (
        <div className="grid gap-2 rounded-zone bg-[color-mix(in_srgb,var(--warn)_14%,transparent)] p-3 text-body-sm text-fg">
          <Person {...personProp(person(row.adjudicator.user_id))} size={20} />
          <span>
            <Trans>Declined:</Trans> <q>{row.adjudicator.note}</q>
          </span>
          <Button
            className="justify-self-start"
            onClick={() => onSend(declinedKeys, row.adjudicator ? [row.adjudicator.user_id] : [])}
          >
            <Trans>Send to someone else</Trans>
          </Button>
        </div>
      ) : null}
      <div className="grid justify-items-start gap-2">
        {row.state === "decided" || row.state === "left-open" ? null : (
          <TextLink onClick={onLeaveOpen}>
            <Icon name="clock" />
            <Trans>Leave open</Trans>
          </TextLink>
        )}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="queue-note" className="text-body-sm font-semibold">
          <Trans>
            Note for the record <span className="font-normal text-fg-dim">Optional</span>
          </Trans>
        </label>
        <Textarea
          id="queue-note"
          rows={2}
          placeholder={t`Why you decided this`}
          value={note}
          onChange={(event) => onNote(event.target.value)}
        />
      </div>
      <p className="m-0 text-body-sm text-fg-dim">
        <Trans>
          What you decide here is stored next to what the reviewers decided. Nothing they said is
          overwritten.
        </Trans>
      </p>
    </div>
  );
}
