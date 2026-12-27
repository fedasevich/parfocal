import { Trans, useLingui } from "@lingui/react/macro";
import {
  getDownloadTaskCountTableUrl,
  type ResultSet,
  type TaskCountState,
  useGetTaskCountTable,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Loader } from "@parfocal/ui/components/loader";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEscRegistry } from "../../keys/esc-owner.tsx";
import { useBindings } from "../../keys/personal-keys.ts";
import { useHotkeys } from "../../keys/use-hotkeys.ts";
import { DownloadRegions } from "../../screens/measurements/download-regions.tsx";
import { usePeople } from "../../screens/people.ts";
import { okData } from "../../screens/placeholder.tsx";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import { ClassKeys } from "../hidden-classes.ts";
import { DockCard } from "../inspector-slots.tsx";
import { useSetPaints } from "../set-maps.tsx";
import { useDrawnSetOpacity } from "../set-opacity.ts";
import type { StageSession } from "../stage-inspector.tsx";
import { OnlyNuclei, RegionShares } from "../stain/share-parts.tsx";
import { usePagedCells, useStageSize } from "../use-paged-cells.ts";
import { buildCellIndex } from "./cell-index.ts";
import { CountCellCard } from "./count-cell-card.tsx";
import { CountGuide } from "./count-guide.tsx";
import { CountLine } from "./count-line.tsx";
import { CountOutlines } from "./count-outlines.tsx";
import { CountPointer } from "./count-pointer.tsx";
import { CountRail, type SaveState } from "./count-rail.tsx";
import { CountShare } from "./count-share.tsx";
import type { Change, SaveProblem } from "./count-store.ts";
import { changeKeys, countTools, lookKeys, markOfKey, toolOfKey } from "./count-tools.ts";
import { SubmitCountDialog, type SubmitKind } from "./submit-count-dialog.tsx";
import { type CountSession, useCountSession } from "./use-count-session.ts";
import { useCountTools } from "./use-count-tools.ts";

const controls = "button, a, summary, [role=slider], [role=radio], [role=checkbox], [role=tab]";

function useFocusOnControl(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const look = () => setOn(document.activeElement?.closest(controls) != null);
    const lookSoon = () => queueMicrotask(look);
    window.addEventListener("focusin", look);
    window.addEventListener("focusout", lookSoon);
    return () => {
      window.removeEventListener("focusin", look);
      window.removeEventListener("focusout", lookSoon);
    };
  }, []);
  return on;
}

function useProblemWords() {
  const { t } = useLingui();
  const person = usePeople();
  return useCallback(
    (problem: SaveProblem, change: Change, now: TaskCountState | undefined) => {
      const who = person(now?.count.changed_by_user_id)?.name ?? t`Someone else`;
      const cutoff = now?.count.rules.cutoffs?.[0]?.toFixed(2) ?? "";
      if (problem === "stale")
        return t`${who} changed the cutoff to ${cutoff}. Your cutoff was not saved.`;
      if (problem === "locked")
        return t`This count was submitted by ${person(now?.submitted_by)?.name ?? t`someone else`}. Your last change was not saved.`;
      return change.rules === undefined
        ? t`The last change was not saved and is taken back. Try again.`
        : t`The cutoff was not saved and is back where it was. Try again.`;
    },
    [person, t],
  );
}

function Measuring({ session, onCannot }: { session: CountSession; onCannot: () => void }) {
  const { state } = session;
  if (state === undefined) return null;
  if (session.measuring)
    return (
      <p role="status" className="m-0 text-body-sm text-fg-dim" data-testid="count-measuring">
        <Trans>Measuring the stain of each cell. This takes a moment.</Trans>
      </p>
    );
  return (
    <>
      <Hint>
        {state.status === "failed" ? (
          <Trans>
            The stain could not be measured. It works on slides in normal light, not on
            fluorescence.
          </Trans>
        ) : (
          <Trans>
            First each nucleus is measured for how brown it is. Then you start counting.
          </Trans>
        )}
      </Hint>
      <OnlyNuclei />
      {state.can_measure ? (
        <Button
          busy={session.sending === "measure"}
          variant="primary"
          className="justify-self-start"
          onClick={() => void session.measure().catch(() => undefined)}
        >
          {state.status === "failed" ? <Trans>Try again</Trans> : <Trans>Measure the stain</Trans>}
        </Button>
      ) : null}
      {state.can_change && state.status === "failed" ? (
        <Button variant="ghost" className="justify-self-start" onClick={onCannot}>
          <Trans>Cannot be counted</Trans>
        </Button>
      ) : null}
    </>
  );
}

function PeopleSubmitted({ session }: { session: CountSession }) {
  const { t } = useLingui();
  const person = usePeople();
  const { state } = session;
  if (state === undefined || state.way !== "own") return null;
  const nameOf = (id: string) => person(id)?.name ?? t`Someone`;
  if (state.waiting_for.length === 0)
    return (
      <SegmentedControl
        wrap
        aria-label={t`Whose count to show`}
        value={state.user_id ?? ""}
        onValueChange={(next) => session.setPerson(String(next))}
        options={state.people.map(({ user_id: id }) => ({ value: id, label: nameOf(id) }))}
      />
    );
  return (
    <div className="grid gap-1.5">
      <Hint>
        <Trans>Everyone counts alone. The counts show once all have submitted.</Trans>
      </Hint>
      <ul className="m-0 grid list-none gap-1 p-0 text-body-sm" data-phi="">
        {state.people.map(({ user_id: id, submitted_at: at }) => (
          <li key={id} className="flex justify-between gap-2">
            <span className="truncate text-fg">{nameOf(id)}</span>
            <span className="text-fg-dim">
              {at === null ? <Trans>Counting</Trans> : <Trans>Submitted</Trans>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatusCard({
  session,
  taskId,
  onNext,
}: {
  session: CountSession;
  taskId: string;
  onNext: (() => void) | null;
}) {
  const { t } = useLingui();
  const person = usePeople();
  const navigate = useNavigate();
  const { state } = session;
  const [failed, setFailed] = useState(false);
  if (state === undefined) return null;
  const submitted = state.submitted_at !== null;
  if (!submitted && state.way !== "own" && state.can_change) return null;
  const who = person(state.submitted_by)?.name;
  return (
    <DockCard section="objects" order={-7}>
      <Zone
        aria-label={t`Status of the count`}
        data-testid="count-status"
        title={
          submitted ? (
            <span className="inline-flex items-center gap-1.5">
              <Icon name="lock" size="sm" />
              <Trans>Submitted and locked</Trans>
            </span>
          ) : undefined
        }
      >
        {submitted ? (
          <Hint>
            {who === undefined ? null : (
              <span data-phi="">
                <Trans>Submitted by {who}.</Trans>{" "}
              </span>
            )}
            {state.not_countable === null ? null : (
              <Trans>The slide could not be counted. {state.not_countable}.</Trans>
            )}
          </Hint>
        ) : state.can_change || state.way === "own" ? null : (
          <Hint>
            <Trans>
              You can look at this count. Only the people assigned to the slide change it.
            </Trans>
          </Hint>
        )}
        <PeopleSubmitted session={session} />
        {submitted ? (
          <div className="flex flex-wrap gap-2">
            {onNext === null ? null : (
              <Button variant="primary" onClick={onNext}>
                <Trans>Next slide</Trans>
                <Icon name="next" size="sm" />
              </Button>
            )}
            {session.unseen ? null : (
              <Button onClick={() => void navigate({ href: `/tasks/${taskId}/results` })}>
                <Trans>See the results</Trans>
              </Button>
            )}
            {state.can_lock ? (
              <Button
                variant="ghost"
                busy={session.sending === "reopen"}
                onClick={() => {
                  setFailed(false);
                  session.reopen().catch(() => setFailed(true));
                }}
              >
                <Trans>Open it again</Trans>
              </Button>
            ) : null}
          </div>
        ) : null}
        {failed ? (
          <p role="alert" className="m-0 text-body-sm text-warn">
            <Trans>The count was not opened again. Try once more.</Trans>
          </p>
        ) : null}
      </Zone>
    </DockCard>
  );
}

function RegionsCard({
  session,
  taskId,
  slideId,
}: {
  session: CountSession;
  taskId: string;
  slideId: string;
}) {
  const { t } = useLingui();
  const table = okData(useGetTaskCountTable(taskId, slideId, session.params).data);
  return (
    <DockCard section="objects" order={-3}>
      <Zone
        title={<Trans>Table and single regions</Trans>}
        aria-label={t`Table and single regions`}
      >
        {table === undefined || table.regions.length === 0 ? null : (
          <Hint>
            <Trans>
              Each region on its own, only to compare. The result is the number at the top.
            </Trans>
          </Hint>
        )}
        <RegionShares table={table} />
        <div>
          <DownloadRegions url={getDownloadTaskCountTableUrl(taskId, slideId, session.params)} />
        </div>
      </Zone>
    </DockCard>
  );
}

export type CountScreenProps = {
  stage: StageSession;
  set: ResultSet;
  taskId: string;
  slideId: string;
  onNext: (() => void) | null;
};

export function CountScreen({ stage, set, taskId, slideId, onNext }: CountScreenProps) {
  const { t } = useLingui();
  const { engine, module, armTool } = stage;
  const { paged, version } = usePagedCells(set.id, () =>
    showUndoToast({ message: t`The cells of ${set.name} could not be loaded. Trying again.` }),
  );
  const wordsOf = useProblemWords();
  const session = useCountSession({
    taskId,
    slideId,
    paged,
    onProblem: (problem, change, now) => showUndoToast({ message: wordsOf(problem, change, now) }),
  });
  const index = useMemo(() => (paged === null ? null : buildCellIndex(paged.summary)), [paged]);
  const paints = useSetPaints(set.id);
  const opacity = useDrawnSetOpacity(set.id);
  const { frame, size } = useStageSize();
  const tools = useCountTools({ engine, paged, index, session, tool: stage.tool, armTool, size });
  const [submitting, setSubmitting] = useState<SubmitKind | null>(null);
  const [submitFailed, setSubmitFailed] = useState(false);
  const { state, view, counted, canChange } = session;
  const locked = state !== undefined && state.submitted_at !== null;
  const open = counted?.open ?? [];
  const micronsPerPixel = engine.getSlide()?.micronsPerPixel ?? null;

  const forward = () => {
    if (tools.step === "finish") {
      setSubmitFailed(false);
      setSubmitting("count");
    } else if (tools.step === "cutoff" && open.length > 0) tools.walk(1);
    else tools.setStep("finish");
  };
  const onStepKey = () => {
    if (tools.asked !== null) return;
    if (tools.reshaping !== null) tools.keepReshaped();
    else if (tools.tool === "count-merge") tools.merge();
    else forward();
  };

  const live = counted !== null && submitting === null;
  const onControl = useFocusOnControl();
  const only = useMemo(
    () => [
      ...lookKeys,
      ...(canChange ? changeKeys : []),
      ...(canChange && !onControl ? ["kstep"] : []),
    ],
    [canChange, onControl],
  );
  const bindings = useBindings(["count"], only, live);
  const undoKeys = useBindings(["global"], ["undo"], live && canChange);
  const now = useRef({ tools, onStepKey });
  now.current = { tools, onStepKey };
  const onKey = useCallback(({ phase, action }: { phase: string; action: string }) => {
    const { tools: held, onStepKey: go } = now.current;
    if (action === "khide") {
      if (phase === "press") held.setHiding(true);
      if (phase === "release") held.setHiding(false);
      return;
    }
    if (phase !== "press") return;
    const tool = toolOfKey[action];
    const mark = markOfKey[action];
    if (tool !== undefined) held.pickTool(tool);
    else if (mark !== undefined) held.setState(mark);
    else if (action === "kclear") held.letCutoffDecide();
    else if (action === "knext") held.walk(1);
    else if (action === "kprev") held.walk(-1);
    else if (action === "klower") held.nudgeCutoff(-1);
    else if (action === "khigher") held.nudgeCutoff(1);
    else if (action === "kstep") go();
    else if (action === "undo") held.undo();
  }, []);
  useHotkeys(bindings, onKey);
  useHotkeys(undoKeys, onKey);

  const escRegistry = useEscRegistry();
  useEffect(
    () =>
      escRegistry?.add("draft", {
        open: () => now.current.tools.canLeave,
        peel: () => now.current.tools.leave(),
      }),
    [escRegistry],
  );
  useEffect(() => {
    if (!countTools.some((tool) => tool === stage.tool)) armTool("count-select");
  }, [stage.tool, armTool]);

  const save: SaveState =
    state === undefined || view === null
      ? "viewing"
      : locked
        ? "locked"
        : !canChange
          ? "viewing"
          : view.saving
            ? "saving"
            : view.failed
              ? "failed"
              : "saved";
  const at = tools.walking && typeof tools.only === "number" ? open.indexOf(tools.only) : -1;
  const byHand = useMemo(() => {
    if (view === null || counted === null) return 0;
    let found = view.edits.filter((edit) => edit.inside).length;
    for (const cell of view.marks.keys()) {
      const row = session.rowOf(cell);
      if (row >= 0 && counted.hidden[row] !== 1) found += 1;
    }
    return found;
  }, [view, counted, session.rowOf]);
  const showsCells = counted !== null && view !== null && state?.not_countable == null;
  return (
    <>
      <ClassKeys engine={engine} />
      <div ref={frame} className="pointer-events-none invisible absolute inset-0" />
      {paged !== null && showsCells ? (
        <CountOutlines
          engine={engine}
          module={module}
          paged={paged}
          version={version}
          counted={counted}
          view={view}
          group={tools.group}
          selected={tools.selected}
          hiding={tools.hiding}
          size={size}
          opacity={opacity}
        />
      ) : null}
      {showsCells ? <CountPointer engine={engine} tools={tools} /> : null}
      {showsCells ? (
        <CountLine
          tools={tools}
          canChange={canChange}
          locked={locked}
          place={at < 0 ? null : { at: at + 1, of: open.length }}
        />
      ) : null}
      <CountRail
        tools={tools}
        canChange={canChange && counted !== null}
        undoable={(view?.undoable ?? 0) > 0}
        open={open.length}
        save={save}
      />
      <StatusCard session={session} taskId={taskId} onNext={onNext} />
      {session.failedToLoad ? (
        <DockCard section="objects" order={-6}>
          <Zone aria-label={t`Stained cells`}>
            <p role="alert" className="m-0 text-body-sm text-fg">
              <Trans>The count could not be loaded.</Trans>
            </p>
            <Button className="justify-self-start" busy={session.retrying} onClick={session.retry}>
              <Trans>Try again</Trans>
            </Button>
          </Zone>
        </DockCard>
      ) : session.unseen ? null : counted === null || view === null ? (
        <DockCard section="objects" order={-6}>
          <Zone title={<Trans>Stained cells</Trans>} aria-label={t`Stained cells`}>
            {state === undefined || state.status === "ready" ? (
              <Loader label={t`Loading the count`} />
            ) : (
              <Measuring
                session={session}
                onCannot={() => {
                  setSubmitFailed(false);
                  setSubmitting("not-countable");
                }}
              />
            )}
          </Zone>
        </DockCard>
      ) : !showsCells ? null : (
        <>
          <CountShare
            numbers={counted.numbers}
            byHand={byHand}
            outside={state?.brown_outside ?? 0}
            inside={state?.inside ?? null}
            group={tools.group}
            onGroup={tools.setGroup}
          />
          <CountGuide
            session={session}
            tools={tools}
            classes={paints}
            onForward={forward}
            onSubmit={(kind) => {
              setSubmitFailed(false);
              setSubmitting(kind);
            }}
          />
          {paged === null ? null : (
            <CountCellCard
              cell={tools.only}
              tools={tools}
              session={session}
              paged={paged}
              classes={paints}
              micronsPerPixel={micronsPerPixel}
              taskId={taskId}
              slideId={slideId}
            />
          )}
          <RegionsCard session={session} taskId={taskId} slideId={slideId} />
        </>
      )}
      <SubmitCountDialog
        kind={submitting}
        numbers={counted?.numbers ?? null}
        shared={state?.way === "together"}
        sending={session.sending === "submit"}
        failed={submitFailed}
        onClose={() => setSubmitting(null)}
        onSubmit={(reason) => {
          setSubmitFailed(false);
          session.submit(reason).then(
            () => {
              setSubmitting(null);
              tools.leave();
            },
            () => setSubmitFailed(true),
          );
        }}
      />
    </>
  );
}
