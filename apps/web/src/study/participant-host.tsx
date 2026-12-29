import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { RadioGroup, RadioRow } from "@parfocal/ui/components/radio-group";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { Zone } from "@parfocal/ui/components/zone";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { warnOnLeave } from "../annotations/unsaved-warning.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { type ParticipantRun, useParticipantRun, writeRun } from "./participant-run.ts";
import { useStudyContext } from "./study-context.ts";
import {
  doneAfterMs,
  giveUpAfterMs,
  giveUpReasonKeys,
  giveUpReasons,
  taskDoneMs,
} from "./study-copy.ts";
import {
  blockedCount,
  type CheckMemory,
  checkMet,
  type PageProbe,
  peekSelector,
  recordBlock,
  recordTask,
  resolveGuard,
  roundTasks,
  type StudyTask,
} from "./study-model.ts";
import {
  clearBlockLog,
  readBlockLog,
  readStudy,
  studyFitsDevice,
  subscribeStudy,
  updateStudy,
  writeGuard,
} from "./study-storage.ts";
import { startStudyUpload, uploadingSink } from "./study-upload.ts";
import { reserveRoomFor, showStudyMap } from "./study-window.ts";
import { readCarry, writeCarry } from "./task-carry.ts";
import { startTaskMeter, studyUiAttribute, type TaskMeter } from "./task-metrics.ts";
import { captureScreen } from "./trace/screen-relay.ts";
import { readStageCameras } from "./trace/stage-cameras.ts";
import { createRecorder, type Recorder } from "./trace/trace-recorder.ts";
import { createBatcher, indexedDbSink } from "./trace/trace-store.ts";
import { useStudy } from "./use-study.ts";

const stamp = () => Date.now();

const traceClock = () => Math.round(performance.timeOrigin + performance.now());

const outsideStudy = (element: Element) => element.closest(`[${studyUiAttribute}]`) === null;

const appProbe = (): PageProbe => ({
  url: `${window.location.pathname}${window.location.search}`,
  count: (selector) => [...document.querySelectorAll(selector)].filter(outsideStudy).length,
  text: () =>
    [...document.body.children]
      .filter((element): element is HTMLElement => element instanceof HTMLElement)
      .filter(outsideStudy)
      .map((element) => element.textContent)
      .join("\n"),
  attribute: (selector, name) =>
    [...document.querySelectorAll(selector)].find(outsideStudy)?.getAttribute(name) ?? null,
  camera: () => readStageCameras()[0],
});

const checkPhase = (memory: CheckMemory) =>
  [
    memory.baseline === undefined ? "" : `baseline ${memory.baseline}`,
    memory.closeUp === undefined ? "" : "close-up",
    memory.peeked ? "peeked" : "",
  ]
    .filter((part) => part !== "")
    .join(", ");

const drainBlocks = () => {
  const entries = readBlockLog();
  if (entries.length === 0) return;
  clearBlockLog();
  updateStudy((state) =>
    entries.reduce(
      (next, entry) =>
        recordBlock(next, entry.sessionId, { taskId: entry.taskId, at: entry.at, to: entry.to }),
      state,
    ),
  );
};

const isConsolePath = (pathname: string): boolean => /^\/study\/console(\/|$)/.test(pathname);

export default function ParticipantHost() {
  const run = useParticipantRun();
  const onConsole = useRouterState({ select: (state) => isConsolePath(state.location.pathname) });
  const onStudy = useRouterState({
    select: (state) => state.location.pathname.startsWith("/study"),
  });
  const sessionId = onConsole || run?.phase === "done" ? undefined : run?.sessionId;
  const recorder = useRef<Recorder | null>(null);

  useEffect(() => startStudyUpload(), []);

  const { t } = useLingui();
  const fits = useSyncExternalStore(subscribeStudy, () => studyFitsDevice());
  useEffect(() => {
    if (fits) return;
    showUndoToast({
      message: t`This browser has no space left for your answers. Keep this page open until the study ends.`,
    });
    return warnOnLeave();
  }, [fits, t]);

  useEffect(() => {
    if (sessionId === undefined) return;
    const batcher = createBatcher(
      sessionId,
      uploadingSink(indexedDbSink()),
      undefined,
      undefined,
      Date.now(),
    );
    const active = createRecorder({
      batcher,
      now: traceClock,
      cameras: () => readStageCameras(),
    });
    active.attach(window);
    const keep = () => void batcher.flush();
    window.addEventListener("pagehide", keep);
    const stopScreen = captureScreen(active.screen);
    recorder.current = active;
    return () => {
      window.removeEventListener("pagehide", keep);
      stopScreen();
      recorder.current = null;
      void active.stop();
    };
  }, [sessionId]);

  if (run === undefined || sessionId === undefined) return null;
  if (run.phase !== "task") return onStudy ? null : <ReturnBar />;
  return (
    <TaskBar
      key={`${run.index}-${run.taskStartedAt ?? 0}`}
      run={run}
      sessionId={sessionId}
      recorder={recorder}
    />
  );
}

function ReturnBar() {
  const router = useRouter();
  return createPortal(
    <div
      {...{ [studyUiAttribute]: "" }}
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
    >
      <section
        className="pointer-events-auto flex items-center gap-3 rounded-zone border border-line bg-surf-panel px-4 py-2.5 shadow-pop"
        data-testid="study-return-bar"
      >
        <p className="text-body text-fg">
          <Trans>Your study goes on on the study page.</Trans>
        </p>
        <Button variant="primary" size="sm" onClick={() => router.history.push("/study")}>
          <Trans>Back to the study</Trans>
        </Button>
      </section>
    </div>,
    document.body,
  );
}

function TaskBar({
  run,
  sessionId,
  recorder,
}: {
  run: ParticipantRun;
  sessionId: string;
  recorder: { current: Recorder | null };
}) {
  const { i18n, t } = useLingui();
  const router = useRouter();
  const context = useStudyContext(run.code);
  const state = useStudy();
  const session = state.sessions.find((entry) => entry.id === sessionId);
  const tasks = roundTasks(state, session);
  const task: StudyTask | undefined = tasks[run.index];
  const startedAt = run.taskStartedAt ?? stamp();
  const meter = useRef<TaskMeter | null>(null);
  const ended = useRef(false);
  const [canGiveUp, setCanGiveUp] = useState(() => stamp() - startedAt >= giveUpAfterMs);
  const [canSayDone, setCanSayDone] = useState(() => stamp() - startedAt >= doneAfterMs);
  const memory = useRef<CheckMemory>({});
  const bar = useRef<HTMLElement | null>(null);
  const [giveUpAt, setGiveUpAt] = useState<number | null>(null);
  const [reason, setReason] = useState<string>("");
  const [closing, setClosing] = useState<{ title: string; success: boolean } | null>(null);
  const guard = task === undefined ? undefined : resolveGuard(task, sessionId, context);
  const guardKey = guard === undefined ? "" : JSON.stringify(guard);

  const taskId = task?.id;
  const firstClick = task?.firstClick;

  useEffect(() => {
    if (taskId === undefined) return;
    const key = `${sessionId}:${taskId}:${startedAt}`;
    const carried = readCarry(key);
    if (carried !== undefined) memory.current = carried.memory;
    const active = startTaskMeter(
      document,
      undefined,
      firstClick,
      () => JSON.stringify(readStageCameras()),
      carried?.meter,
    );
    meter.current = active;
    const keep = () => writeCarry({ key, meter: active.snapshot(), memory: memory.current });
    window.addEventListener("pagehide", keep);
    if (carried === undefined) recorder.current?.mark(taskId, "start");
    return () => {
      window.removeEventListener("pagehide", keep);
      active.stop();
      meter.current = null;
    };
  }, [sessionId, taskId, startedAt, firstClick, recorder]);

  const recorded = session?.tasks?.some((record) => record.id === taskId) === true;
  useEffect(() => {
    if (!recorded || ended.current) return;
    writeRun({ ...run, phase: "seq" });
    router.history.push("/study");
  }, [recorded, run, router]);

  const watchesPeek = task?.check?.camera === "peek-and-return";
  useEffect(() => {
    if (!watchesPeek) return;
    const observer = new MutationObserver(() => {
      if (memory.current.closeUp !== undefined && document.querySelector(peekSelector) !== null) {
        memory.current.peeked = true;
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [watchesPeek]);

  const hasTask = task !== undefined;
  useEffect(() => {
    const shown = bar.current;
    if (!hasTask || shown === null) return;
    return reserveRoomFor(shown);
  }, [hasTask]);

  const showMap = task?.map === "always";
  useEffect(() => {
    showStudyMap(showMap);
    return () => showStudyMap(false);
  }, [showMap]);

  useEffect(() => {
    writeGuard(guardKey === "" ? undefined : (JSON.parse(guardKey) as typeof guard));
    return () => writeGuard(undefined);
  }, [guardKey]);

  const finish = (success: boolean, end: number, why: string | null) => {
    if (task === undefined || ended.current) return;
    ended.current = true;
    writeGuard(undefined);
    drainBlocks();
    const counts = meter.current?.counts() ?? {
      clicks: 0,
      deadClicks: 0,
      silentControlClicks: 0,
      keys: 0,
      wheels: 0,
    };
    const moves = meter.current?.firstMoves() ?? {
      timeToFirstActionMs: null,
      timeToFirstInputMs: null,
      firstClickCorrect: null,
      pathStraightness: null,
    };
    const known = readStudy().sessions.find((entry) => entry.id === sessionId);
    updateStudy((current) =>
      recordTask(
        current,
        sessionId,
        {
          id: task.id,
          idx: run.index,
          title: task.title,
          goal: task.instruction,
          success,
          durationMs: Math.max(0, end - startedAt),
          clicks: counts.clicks,
          deadClicks: counts.deadClicks,
          silentControlClicks: counts.silentControlClicks,
          blocked: known === undefined ? 0 : blockedCount(known, task.id),
          keys: counts.keys,
          wheels: counts.wheels,
          seq: null,
          notes: {},
          reason: why,
          endedAt: end,
          ...moves,
        },
        startedAt,
      ),
    );
    recorder.current?.mark(task.id, "end", success ? "done" : "gave-up");
    closeGiveUp();
    setClosing({ title: task.title, success });
    window.setTimeout(() => {
      writeRun({ ...run, phase: "seq" });
      router.history.push("/study");
    }, taskDoneMs);
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      drainBlocks();
      if (stamp() - startedAt >= giveUpAfterMs) setCanGiveUp(true);
      if (stamp() - startedAt >= doneAfterMs) setCanSayDone(true);
      if (task?.check === undefined || giveUpAt !== null) return;
      if (window.location.pathname === "/study") return;
      const met = checkMet(task, context, appProbe(), memory.current);
      bar.current?.setAttribute("data-check", checkPhase(memory.current));
      if (met) finish(true, stamp(), null);
    }, 500);
    return () => window.clearInterval(timer);
  });

  if (task === undefined) return null;

  const closeGiveUp = () => {
    setGiveUpAt(null);
    setReason("");
  };

  return (
    <>
      {createPortal(
        <div
          {...{ [studyUiAttribute]: "" }}
          className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
        >
          <section
            aria-label={t`Study task`}
            className="pointer-events-auto flex max-w-3xl items-center gap-3 rounded-zone border border-line bg-surf-panel px-4 py-2.5 shadow-pop"
            data-testid="study-task-bar"
            ref={bar}
          >
            <span className="shrink-0 text-caption font-semibold text-accent">
              <Trans>
                Task {run.index + 1} of {tasks.length}
              </Trans>
            </span>
            <p className="min-w-0 text-body text-fg" data-testid="study-goal">
              {task.instruction}
            </p>
            {task.check === undefined && canSayDone ? (
              <Button variant="primary" size="sm" onClick={() => finish(true, stamp(), null)}>
                <Trans>I'm done</Trans>
              </Button>
            ) : null}
            {canGiveUp ? (
              <Button size="sm" onClick={() => setGiveUpAt(stamp())}>
                <Trans>I can't find it</Trans>
              </Button>
            ) : null}
          </section>
        </div>,
        document.body,
      )}
      {closing === null
        ? null
        : createPortal(
            <TaskDoneOverlay title={closing.title} success={closing.success} />,
            document.body,
          )}
      <SmallModal
        open={giveUpAt !== null}
        onOpenChange={(open) => {
          if (!open) closeGiveUp();
        }}
        title={<Trans>What got in the way?</Trans>}
        subtitle={
          <Trans>Choose the answer that fits best. You can also go back and keep trying.</Trans>
        }
        primaryLabel={<Trans>Continue</Trans>}
        primaryDisabled={reason === ""}
        onPrimary={() => {
          if (giveUpAt !== null && reason !== "") finish(false, giveUpAt, reason);
        }}
        cancelLabel={t`Back to the task`}
        onCancel={closeGiveUp}
      >
        <RadioGroup
          aria-label={t`Reason`}
          value={reason}
          onValueChange={(value) => setReason(String(value))}
        >
          {giveUpReasonKeys.map((key, index) => {
            const label = giveUpReasons[index];
            return label === undefined ? null : (
              <RadioRow key={key} value={key} title={i18n._(label)} />
            );
          })}
        </RadioGroup>
      </SmallModal>
    </>
  );
}

function TaskDoneOverlay({ title, success }: { title: string; success: boolean }) {
  return (
    <div
      {...{ [studyUiAttribute]: "" }}
      className="fixed inset-0 z-[70] grid place-items-center bg-surf-page/40 p-6 backdrop-blur-md motion-safe:animate-[pf-fade-in_var(--motion-slow)_ease-out]"
    >
      <Zone
        role="status"
        data-testid="study-task-done"
        className="w-full max-w-xl justify-items-center gap-3 p-8 text-center shadow-pop"
      >
        <span
          aria-hidden="true"
          className={`grid size-14 place-items-center rounded-full border-2 ${success ? "border-ok text-ok" : "border-line text-fg-dim"} motion-safe:animate-[pf-pop_var(--motion-slower)_ease-out]`}
        >
          <Icon name={success ? "check" : "info"} />
        </span>
        <p className="text-caption font-semibold tracking-wide text-accent uppercase">
          {success ? <Trans>Task done</Trans> : <Trans>Task closed</Trans>}
        </p>
        <p className="text-title font-semibold">{title}</p>
      </Zone>
    </div>
  );
}
