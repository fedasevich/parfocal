import { Trans, useLingui } from "@lingui/react/macro";
import {
  type AdjudicationObject,
  type AdjudicatorOutlineDraft,
  type AnonymousSettledOutline,
  clearAdjudicationOutline,
  decideAdjudication,
  getGetMyAdjudicationQueryKey,
  type MyAdjudicationTask,
  settleAdjudicationOutline,
  useGetMe,
  useGetMyAdjudication,
  useGetReviewTask,
  useListProjectClasses,
} from "@parfocal/api-client";
import { Button, buttonVariants } from "@parfocal/ui/components/button";
import { KeyValueList } from "@parfocal/ui/components/connect-model";
import { DecisionButtons } from "@parfocal/ui/components/decision-buttons";
import {
  EvidenceList,
  EvidenceRow,
  ProgressDots,
  QuotedNote,
} from "@parfocal/ui/components/disagreements";
import { Icon } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { Loader } from "@parfocal/ui/components/loader";
import { SlidesPopover } from "@parfocal/ui/components/review-popovers";
import { ReviewTopBar } from "@parfocal/ui/components/review-top-bar";
import { SidePanel } from "@parfocal/ui/components/side-panel";
import { ObjectIdTag, StatusTag } from "@parfocal/ui/components/tag";
import { Textarea } from "@parfocal/ui/components/textarea";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AccountMenu } from "../../shell/account-menu.tsx";
import { destinations } from "../../shell/destinations.ts";
import { personOf } from "../../shell/global-shell.tsx";
import { useRouterLink } from "../../shell/router-link.tsx";
import { slideLink } from "../../shell/slide-link.ts";
import { useReviewConfidence } from "../../viewer/use-score-hidden.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { useScreenToast } from "../project/screen-toast.tsx";
import { AiClaimAnswer, ObjectFacts } from "../review/ai-claim.tsx";
import { toReviewStyle } from "../review/decision-mapping.ts";
import { answersOf, showsClaim } from "../review/decision-style.ts";
import { taskDisplayView } from "../review/display-model.ts";
import { DisplayTab } from "../review/display-tab.tsx";
import { fromMentionTokens } from "../review/mention-picking.ts";
import { nextObjectAction, previousObjectAction, useObjectKeys } from "../review/object-keys.ts";
import { useMyDisplay } from "../review/use-my-display.ts";
import { slideThumbUrl } from "../slide-thumb-url.ts";
import {
  adjudicatorCard,
  allDecidedHeading,
  decidedRows,
  sentNoteLine,
} from "./adjudicator-card.ts";
import { DisagreementStage } from "./disagreement-stage.tsx";
import { NotSavedBanner, signOffReadsOf, useOptimisticQueue } from "./optimistic-saves.tsx";
import { type SettledShape, useOutlineDrawing } from "./outline-drawing.ts";
import { OutlineSettle } from "./outline-settle.tsx";
import { adjudicationCleared, adjudicationDecided, adjudicationSettled } from "./queue-patches.ts";
import { RegroupedLines } from "./regrouped-lines.tsx";
import {
  type LetterOutline,
  letterOutlines,
  settledShape,
  settledStageOutline,
} from "./reviewer-outlines.ts";
import { countOf } from "./text.ts";

const noStageOutlines: readonly LetterOutline[] = [];

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

const dueText = (iso: string | null | undefined) =>
  iso
    ? new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })
    : "";

export function AdjudicatorView({ taskId }: { taskId: string }) {
  const { t } = useLingui();

  const adjudicationQuery = useGetMyAdjudication(taskId);
  const taskQuery = useGetReviewTask(taskId);
  const adjudication = okData(adjudicationQuery.data);
  const task = okData(taskQuery.data);
  const myDisplay = useMyDisplay(taskId);
  const display = myDisplay ? taskDisplayView(myDisplay, task?.code ?? "") : undefined;
  const me = okData(useGetMe().data);
  const classList = okData(
    useListProjectClasses(task?.project_id ?? "", { query: { enabled: Boolean(task) } }).data,
  );
  const look = {
    style: toReviewStyle(task?.decision),
    classes: (classList ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      color: item.colour,
    })),
  };
  const confidence = useReviewConfidence();
  const person = usePeople();
  const renderLink = useRouterLink();
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [tab, setTab] = useState("review");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const toast = useScreenToast();
  const { queue: saves, status: saveStatus } = useOptimisticQueue<MyAdjudicationTask>(
    getGetMyAdjudicationQueryKey(taskId),
    signOffReadsOf(taskId),
  );
  const settleSave = (target: AdjudicationObject, data: AdjudicatorOutlineDraft) => {
    const at = new Date().toISOString();
    const where = { slideId: target.slide_id, object: target.object };
    void saves.push({
      patch: (task) => adjudicationSettled(task, where, data, at),
      send: () => settleAdjudicationOutline(taskId, target.slide_id, target.object, data),
    });
  };
  const clearSave = (target: AdjudicationObject) => {
    const where = { slideId: target.slide_id, object: target.object };
    void saves.push({
      patch: (task) => adjudicationCleared(task, where),
      send: () => clearAdjudicationOutline(taskId, target.slide_id, target.object),
    });
  };
  const drawing = useOutlineDrawing();
  const restoreOutline = (
    target: AdjudicationObject,
    before: AnonymousSettledOutline | null | undefined,
  ) => {
    if (!before) {
      clearSave(target);
      return;
    }
    settleSave(
      target,
      before.from_reviewer
        ? { reviewer: before.from_reviewer }
        : { geometry: settledShape(before) },
    );
  };
  const settle = (target: AdjudicationObject, data: AdjudicatorOutlineDraft, message: string) => {
    const before = target.settled_outline;
    settleSave(target, data);
    toast.show(message, () => restoreOutline(target, before));
  };
  const settleDrawn = (target: AdjudicationObject) => (geometry: SettledShape) =>
    settle(target, { geometry }, t`New outline settled for ${target.object}`);
  const objects = adjudication?.objects ?? [];
  const decided = objects.filter((object) => object.decision !== null);
  const counted = decidedRows(decided, look);
  const counts = {
    agree: counted.filter((row) => row.tone === "ok").length,
    disagree: counted.filter((row) => row.tone === "bad").length,
    unsure: counted.filter((row) => row.tone === "warn").length,
    open: objects.length - decided.length,
  };
  const allDone = objects.length > 0 && counts.open === 0;
  const current = objects[Math.max(0, Math.min(objects.length - 1, index))];
  const asker = person(adjudication?.asked_by_user_id)?.name.split(" ")[0] ?? t`The researcher`;
  const goTo = (next: number) => {
    drawing.stop();
    setIndex(((next % objects.length) + objects.length) % objects.length);
  };
  const outlines = useMemo(() => letterOutlines(current), [current]);
  const stageOutlines = useMemo(
    () => settledStageOutline(outlines, current?.object ?? "", current?.settled_outline),
    [outlines, current?.object, current?.settled_outline],
  );
  const decide = (raw: string) => {
    if (!current) return;
    const note = notes[current.key]?.trim() || null;
    const where = { slideId: current.slide_id, object: current.object };
    void saves.push({
      patch: (task) => adjudicationDecided(task, where, raw, note),
      send: () => decideAdjudication(taskId, current.slide_id, current.object, { raw, note }),
    });
    const at = objects.indexOf(current);
    const next = [...objects.slice(at + 1), ...objects.slice(0, at)].find(
      (object) => object.decision === null,
    );
    if (next) goTo(objects.indexOf(next));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey || allDone) return;
      if (drawing.drawingKey !== null) return;
      const raw = current
        ? answersOf(look.style, look.classes, { class_name: current.ai.class_name }).find(
            (item) => item.key.toLowerCase() === event.key.toLowerCase(),
          )?.raw
        : undefined;
      if (raw !== undefined) {
        event.preventDefault();
        decide(raw);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const position = current ? objects.indexOf(current) : 0;
  const stepLive = !allDone && current !== undefined && drawing.drawingKey === null;
  const stepTo = (next: number) => {
    if (next >= 0) goTo(next);
  };
  useObjectKeys(
    () => stepTo(position + 1),
    () => stepTo(position - 1),
    stepLive,
  );

  const shown = allDone ? objects[objects.length - 1] : current;
  const percent = objects.length ? Math.round((100 * decided.length) / objects.length) : 0;
  const card = current ? adjudicatorCard(current, look, confidence) : null;
  const sentLine = sentNoteLine(asker, adjudication?.note ?? null);
  const review = allDone ? (
    <div className="grid content-start gap-4 p-1">
      <Icon name="check" size="lg" className="text-ok" />
      <h2 className="m-0 text-title font-semibold text-fg">
        {allDecidedHeading(objects.length, asker)}
      </h2>
      <p className="m-0 text-body-sm text-fg-dim">
        <Trans>Your decisions sit next to the reviewers' answers and never replace them.</Trans>
      </p>
      <KeyValueList
        tight
        rows={decidedRows(objects, look).map((row) => ({
          icon: row.kind === "cell" ? "target" : "flag",
          label: row.object,
          value:
            row.word !== null && row.tone !== null ? (
              <StatusTag tone={row.tone}>{row.word}</StatusTag>
            ) : (
              ""
            ),
        }))}
      />
      <Button className="justify-self-start" onClick={() => void navigate({ to: "/my-work" })}>
        <Trans>Back to My work</Trans>
      </Button>
    </div>
  ) : current && card ? (
    <div className="grid content-start gap-4">
      <div className="flex items-center justify-between">
        <span className="text-body-sm text-fg-dim">
          <Trans>{asker} asked you to decide</Trans>
        </span>
        <ObjectIdTag size="lg">{current.object}</ObjectIdTag>
      </div>
      {sentLine ? <QuotedNote>{sentLine}</QuotedNote> : null}
      <ProgressDots
        current={objects.indexOf(current)}
        onJump={goTo}
        summary={t`${decided.length} of ${objects.length} decided`}
        items={objects.map((object) => ({
          key: object.key,
          label: object.object,
          value:
            object.decision === null
              ? null
              : countOf(look.style, object.decision, object.ai.class_name),
        }))}
      />
      <div className="grid gap-1">
        <small className="text-body-sm font-semibold text-fg">
          {card.why ??
            t`Answers of the reviewers: ${card.tally.agree} agree, ${card.tally.disagree} disagree, ${card.tally.unsure} not sure`}
        </small>
        <p data-slot="object-facts" className="m-0 text-body-sm text-fg-dim empty:hidden">
          <ObjectFacts object={current} />
        </p>
        {card.hiddenNote ? <p className="m-0 text-body-sm text-fg-dim">{card.hiddenNote}</p> : null}
        {card.drawnBy ? <p className="m-0 text-body-sm text-fg-dim">{card.drawnBy}</p> : null}
      </div>
      {card.claim ? (
        <section aria-label={t`AI says`} className="grid gap-2">
          <span className="text-caption font-semibold text-fg-dim">
            <Trans>AI says</Trans>
          </span>
          <AiClaimAnswer claim={card.claim} classes={look.classes} className="text-body" />
        </section>
      ) : null}
      <h2 className="m-0 text-title font-semibold text-fg">{card.headline}</h2>
      <EvidenceList>
        {card.reviewers.map((line) => (
          <EvidenceRow key={line.letter} icon="user" title={t`Reviewer ${line.letter}`}>
            <StatusTag tone={line.tone}>{line.text}</StatusTag>
            {line.note ? (
              <QuotedNote>
                {fromMentionTokens(line.note, (userId) => person(userId)?.name)}
              </QuotedNote>
            ) : null}
          </EvidenceRow>
        ))}
      </EvidenceList>
      <RegroupedLines
        object={current.object}
        drawn={current.drawn ?? false}
        made={(current.regrouped ?? []).map((made) => ({
          ...made,
          who: t`Reviewer ${made.reviewer}`,
        }))}
      />
      {outlines.length > 0 ? (
        <OutlineSettle
          drawn={current.drawn ?? false}
          choices={outlines.map((entry) => ({
            key: entry.letter,
            hex: entry.hex,
            label: t`Outline of reviewer ${entry.letter}`,
          }))}
          settledFrom={
            current.settled_outline ? (current.settled_outline.from_reviewer ?? null) : undefined
          }
          drawing={drawing}
          active={drawing.drawingKey === current.key}
          canCopy={showsClaim(look.style) || Boolean(current.settled_outline)}
          busy={false}
          onOriginal={
            current.regrouped?.length
              ? () =>
                  settle(current, { ai: true }, t`Original outline settled for ${current.object}`)
              : undefined
          }
          onPick={(letter) =>
            settle(
              current,
              { reviewer: letter },
              t`Outline of reviewer ${letter} settled for ${current.object}`,
            )
          }
          onDraw={(how) => drawing.start(current.key, how)}
          onDone={() => drawing.commit(settleDrawn(current))}
        />
      ) : null}
      <div className="grid gap-1.5">
        <label htmlFor="adjudication-note" className="text-body-sm font-semibold">
          <Trans>
            Note for the record <span className="font-normal text-fg-dim">Optional</span>
          </Trans>
        </label>
        <Textarea
          id="adjudication-note"
          rows={2}
          placeholder={t`Why you decided this`}
          value={notes[current.key] ?? current.decision_note ?? ""}
          onChange={(event) => setNotes({ ...notes, [current.key]: event.target.value })}
        />
      </div>
      <p className="m-0 text-center text-body-sm text-fg-dim">
        <Trans>Reviewers stay anonymous to you, so the decision is about the tissue.</Trans>
      </p>
    </div>
  ) : (
    <p className="m-0 text-body-sm text-fg-dim">
      <Trans>Nothing is queued for you on this task.</Trans>
    </p>
  );
  const foot =
    allDone || !current ? undefined : (
      <>
        <DecisionButtons
          decisionStyle={look.style.kind}
          classes={look.classes}
          aiClass={current.ai.class_name}
          range={{ agreeFrom: look.style.agreeFrom, disagreeTo: look.style.disagreeTo }}
          label={t`Your decision on ${current.object}`}
          value={current.decision ?? undefined}
          onValueChange={decide}
        />
        <div className="flex items-center justify-between">
          <Button
            variant="ghost"
            disabled={position === 0}
            title={position === 0 ? t`This is the first object` : undefined}
            onClick={() => stepTo(position - 1)}
          >
            <Icon name="back" />
            <Trans>Previous</Trans>
            <Keycap action={previousObjectAction} size="sm" />
          </Button>
          <Button variant="ghost" onClick={() => stepTo(position + 1)}>
            {current.decision ? t`Next` : t`Skip for now`}
            <Keycap action={nextObjectAction} size="sm" />
            <Icon name="next" />
          </Button>
        </div>
      </>
    );
  const slideLabels = [...new Set(objects.map((object) => object.slide_label))];
  if ([adjudicationQuery, taskQuery].some(failedToLoad)) {
    return (
      <main className="p-8">
        <LoadFailed
          title={<Trans>The objects to decide could not load</Trans>}
          queries={[adjudicationQuery, taskQuery]}
        />
      </main>
    );
  }
  if (adjudication === undefined || task === undefined)
    return <Loader label={t`Opening the objects to decide`} size="page" />;
  return (
    <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-page">
      {toast.node}
      {saveStatus.failed > 0 ? (
        <div className="fixed inset-x-0 top-16 z-60 flex justify-center px-4">
          <NotSavedBanner
            failed={saveStatus.failed}
            onRetry={saves.retry}
            onDismiss={saves.discard}
          />
        </div>
      ) : null}
      <ReviewTopBar
        mode="adjudicate"
        taskName={t`Adjudication · ${task?.code ?? ""}`}
        taskSub={task?.due_on ? t`${task.name} · due ${dueText(task.due_on)}` : (task?.name ?? "")}
        slideName={shown?.slide_label ?? ""}
        slideThumb={shown ? slideThumbUrl(shown.slide_id) : undefined}
        progress={counts}
        slidesPopover={
          <SlidesPopover
            ariaLabel={t`Slides with objects queued for you`}
            folderHeading={t`Slides with objects for you`}
            showKeys={false}
            folderSlides={slideLabels.map((label) => {
              const count = objects.filter((object) => object.slide_label === label).length;
              const open = label === (shown?.slide_label ?? slideLabels[0]);
              return {
                id: label,
                name: label,
                sub: t`${count} object${count === 1 ? "" : "s"} · ${decided.length} decided`,
                thumb: slideThumbUrl(
                  objects.find((object) => object.slide_label === label)?.slide_id ?? "",
                ),
                resultSets: count,
                current: open,
                status: open
                  ? { label: t`Open`, tone: "accent" as const }
                  : { label: t`Queued`, tone: "neutral" as const },
              };
            })}
            onPick={(label) => {
              const target = objects.findIndex((object) => object.slide_label === label);
              if (target >= 0) goTo(target);
            }}
          />
        }
        progressTitle={t`${decided.length} of ${objects.length} decided`}
        progressSub={t`Objects queued for you`}
        primaryTitle={`${percent}% decided`}
        onPrimary={() => void navigate({ to: "/my-work" })}
        backHref={destinations.myWork()}
        renderLink={renderLink}
        accountSlot={<AccountMenu me={me} person={personOf(me)} />}
      />
      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_470px]">
        <div className="relative flex min-h-0 overflow-hidden bg-canvas">
          {shown && task ? (
            <Link
              {...slideLink({
                projectId: task.project_id,
                slideId: shown.slide_id,
                taskId,
                mode: "review",
                object: shown.object,
              })}
              data-testid="open-in-review"
              title={t`Open ${shown.object} on the whole slide in Review`}
              className={`absolute top-3 right-3 z-30 ${buttonVariants({ size: "sm" })}`}
            >
              <Icon name="eye" />
              <Trans>Open in Review</Trans>
            </Link>
          ) : null}
          {shown ? (
            <DisagreementStage
              taskId={taskId}
              slideId={shown.slide_id}
              object={shown.object}
              claimHidden={!showsClaim(look.style)}
              outlines={shown === current ? stageOutlines : noStageOutlines}
              draw={
                current && shown === current
                  ? drawing.stageDraw(current.key, current.settled_outline, settleDrawn(current))
                  : null
              }
            />
          ) : null}
        </div>
        <SidePanel
          width={470}
          value={tab}
          onValueChange={setTab}
          tabs={[
            { value: "review", label: t`Review`, body: review, ...(foot ? { foot } : {}) },
            {
              value: "display",
              label: t`Display`,
              body: (
                <DisplayTab
                  drawn={current?.drawn ?? false}
                  display={display}
                  preset={null}
                  extraLocks={[]}
                  confidence={confidence === "frequency" ? "word" : confidence}
                />
              ),
            },
          ]}
        />
      </div>
    </main>
  );
}
