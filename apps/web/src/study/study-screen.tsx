import { Trans, useLingui } from "@lingui/react/macro";
import { Banner, InlineError } from "@parfocal/ui/components/banner";
import { Button, buttonVariants } from "@parfocal/ui/components/button";
import { Input } from "@parfocal/ui/components/input";
import { PageTitle } from "@parfocal/ui/components/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { StatusTag } from "@parfocal/ui/components/tag";
import { Textarea } from "@parfocal/ui/components/textarea";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { now } from "../clock.ts";
import { isRound5Set } from "./console-model.ts";
import { ConsoleParticipants } from "./console-participants.tsx";
import { PrepareParticipant } from "./prepare-participant.tsx";
import { useStudyContext } from "./study-context.ts";
import {
  checkMet,
  currentRound,
  durationSeconds,
  editTasks,
  isFrozen,
  nextTask,
  type Outcome,
  type PageProbe,
  recordBlock,
  recordResult,
  resolveGuard,
  resolveStartPath,
  round5Tasks,
  startNextRound,
  startSession,
  summariseRound,
} from "./study-model.ts";
import { StudyResultsPanel } from "./study-results-panel.tsx";
import { clearBlockLog, readBlockLog, readStudy, writeGuard, writeStudy } from "./study-storage.ts";
import { startStudyUpload, useUploadState } from "./study-upload.ts";
import { taskWindowName } from "./study-window.ts";
import { StudyWorkspaceNotice, useStudyWorkspace } from "./study-workspace.tsx";
import { openRecording, type Recording } from "./trace/open-recording.ts";
import { storedRecording } from "./trace/recording-source.ts";
import { ReplayPanel } from "./trace/replay-panel.tsx";
import { receiveTaskWindow } from "./trace/screen-relay.ts";
import type { CameraSample } from "./trace/trace-model.ts";
import { createRecorder, type Recorder } from "./trace/trace-recorder.ts";
import { createBatcher, indexedDbSink } from "./trace/trace-store.ts";

const blockLine = (blocks: { taskId: string; to: string }[]): string =>
  ` · blocked ${blocks.map((attempt) => `${attempt.taskId} to ${attempt.to}`).join(", ")}`;

const stamp = () => now().getTime();

const traceClock = () => Math.round(performance.timeOrigin + performance.now());

const timerText = (seconds: number, target: number | undefined): string =>
  target === undefined ? `${seconds}s` : `${seconds}s / ${target}s`;

const documentOf = (target: Window | null): Document | undefined => {
  try {
    return target?.document;
  } catch {
    return undefined;
  }
};

const probeOf = (target: Window | null): PageProbe | undefined => {
  try {
    if (target === null || target.closed) return undefined;
    const { document: page, location } = target;
    return {
      url: `${location.pathname}${location.search}`,
      count: (selector) => page.querySelectorAll(selector).length,
      text: () => page.body?.textContent ?? "",
    };
  } catch {
    return undefined;
  }
};

export function StudyScreen() {
  const { t } = useLingui();
  const [state, setState] = useState(() => readStudy());
  const round = currentRound(state);
  const frozen = isFrozen(state, round.number);
  const [draft, setDraft] = useState(() => JSON.stringify(round.tasks, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [participant, setParticipant] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [taskStart, setTaskStart] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const context = useStudyContext();
  const studyWorkspace = useStudyWorkspace();
  const taskWindow = useRef<Window | null>(null);
  const staleDocument = useRef<Document | undefined>(undefined);
  const recorder = useRef<Recorder | null>(null);
  const sink = useRef(indexedDbSink());
  const [recorderState, setRecorderState] = useState<"loading" | "ready" | "blocked">("loading");
  const [replay, setReplay] = useState<{ sessionId: string; recording: Recording } | null>(null);
  const upload = useUploadState();

  useEffect(() => startStudyUpload(), []);

  useEffect(() => {
    let cancelled = false;
    import("./trace/screen-capture.ts").then(
      () => {
        if (!cancelled) setRecorderState("ready");
      },
      () => {
        if (!cancelled) setRecorderState("blocked");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const taskCameras = useRef<CameraSample[]>([]);
  useEffect(
    () =>
      receiveTaskWindow({
        screen: (event) => recorder.current?.screen(event),
        cameras: (cameras) => {
          taskCameras.current = cameras;
        },
      }),
    [],
  );

  useEffect(
    () => () => {
      void recorder.current?.stop();
    },
    [],
  );

  useEffect(() => {
    const refresh = () => setState(readStudy());
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    if (taskStart === null) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 500);
    return () => window.clearInterval(timer);
  }, [taskStart]);

  const commit = (next: typeof state) => {
    setState(next);
    writeStudy(next);
  };

  const active = state.sessions.find((session) => session.id === activeId);
  const current = active === undefined ? undefined : nextTask(round, active);
  const elapsed = taskStart === null ? 0 : Math.max(0, Math.round((stamp() - taskStart) / 1000));
  const guard =
    active === undefined || current === undefined || taskStart === null
      ? undefined
      : resolveGuard(current, active.id, context);
  const guardKey = guard === undefined ? "" : JSON.stringify(guard);
  const startPath = current === undefined ? undefined : resolveStartPath(current, context);

  useEffect(() => {
    writeGuard(guardKey === "" ? undefined : (JSON.parse(guardKey) as typeof guard));
    return () => writeGuard(undefined);
  }, [guardKey]);

  useEffect(() => {
    const entries = readBlockLog();
    if (entries.length === 0) return;
    clearBlockLog();
    const merged = entries.reduce(
      (next, entry) =>
        recordBlock(next, entry.sessionId, { taskId: entry.taskId, at: entry.at, to: entry.to }),
      state,
    );
    commit(merged);
  });

  const begin = () => {
    const name = participant.trim();
    if (name === "") return;
    const id = `s${state.sessions.length + 1}-${stamp()}`;
    void recorder.current?.stop();
    recorder.current = createRecorder({
      batcher: createBatcher(id, sink.current),
      now: traceClock,
      cameras: () => taskCameras.current,
    });
    commit(startSession(state, name, id, stamp()));
    setActiveId(id);
    setTaskStart(null);
    setParticipant("");
  };

  const finish = (outcome: Outcome, auto = false) => {
    if (active === undefined || current === undefined || taskStart === null) return;
    recorder.current?.mark(current.id, "end", outcome);
    commit(
      recordResult(state, active.id, {
        taskId: current.id,
        startedAt: taskStart,
        endedAt: stamp(),
        outcome,
        ...(auto ? { auto } : {}),
      }),
    );
    setTaskStart(null);
  };

  const startTask = () => {
    setTaskStart(stamp());
    if (current !== undefined) recorder.current?.mark(current.id, "start");
    if (startPath === undefined) return;
    taskWindow.current = window.open(startPath, taskWindowName);
    staleDocument.current = documentOf(taskWindow.current);
    recorder.current?.attach(taskWindow.current);
  };

  useEffect(() => {
    if (taskStart === null || current?.check === undefined) return;
    if (documentOf(taskWindow.current) === staleDocument.current) return;
    const page = probeOf(taskWindow.current);
    if (page !== undefined && checkMet(current, context, page)) finish("done", true);
  });
  void tick;

  const saveTasks = () => {
    const result = editTasks(state, round.number, draft);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    setError(null);
    commit(result.state);
  };

  const nextRound = () => {
    const next = startNextRound(state);
    commit(next);
    setDraft(JSON.stringify(currentRound(next).tasks, null, 2));
    setActiveId(null);
    setTaskStart(null);
  };

  useEffect(() => {
    if (active !== undefined && current === undefined && recorder.current !== null) {
      void recorder.current.stop();
      recorder.current = null;
    }
  });

  const showReplay = async (sessionId: string) => {
    setReplay({ sessionId, recording: await openRecording(storedRecording(sessionId)) });
  };

  const summary = summariseRound(state, round.number);
  const roundFive = isRound5Set(round.tasks);
  const localSessions = state.sessions.filter((session) => session.round === round.number);

  const useRoundFive = () => {
    const opened = frozen ? startNextRound(state) : state;
    const result = editTasks(opened, currentRound(opened).number, JSON.stringify(round5Tasks));
    if (!result.ok) return;
    commit(result.state);
    setDraft(JSON.stringify(currentRound(result.state).tasks, null, 2));
    setActiveId(null);
    setTaskStart(null);
  };

  const downloadLocal = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `study-round-${round.number}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <main
      className="min-h-dvh bg-surf-page text-fg"
      data-testid="study-screen"
      data-upload={upload}
    >
      <div className="mx-auto grid max-w-6xl gap-6 px-6 py-8">
        <header className="grid gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="grid gap-1">
              <PageTitle>
                <Trans>Study console</Trans>
              </PageTitle>
              <p className="text-body text-fg-dim" data-testid="study-round" data-frozen={frozen}>
                {roundFive ? (
                  <Trans>Round 5 task set, {round.tasks.length} tasks.</Trans>
                ) : (
                  <Trans>A custom task set of {round.tasks.length} tasks.</Trans>
                )}{" "}
                {frozen ? (
                  <Trans>
                    Round {round.number}. Its screens and tasks are frozen so sessions compare.
                  </Trans>
                ) : (
                  <Trans>
                    Round {round.number}. No session has run yet, so the tasks can change.
                  </Trans>
                )}
              </p>
            </div>
            <StatusTag
              tone={upload === "sending" ? "accent" : upload === "waiting" ? "warn" : "ok"}
              data-testid="study-upload-state"
            >
              {upload === "sending" ? (
                <Trans>Sending results</Trans>
              ) : upload === "waiting" ? (
                <Trans>Results waiting to send</Trans>
              ) : (
                <Trans>Results sent</Trans>
              )}
            </StatusTag>
          </div>
          {roundFive ? null : (
            <Banner
              tone="warn"
              inline
              data-testid="study-not-round5"
              actions={
                <Button size="sm" onClick={useRoundFive}>
                  <Trans>Use the round 5 tasks</Trans>
                </Button>
              }
            >
              <Trans>
                This browser holds an older task set, not the {round5Tasks.length} round 5 tasks. A
                participant who starts in this browser gets these tasks.
              </Trans>
            </Banner>
          )}
          <ol
            className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3"
            aria-label={t`Tasks in this round`}
            data-testid="study-task-list"
          >
            {round.tasks.map((task, index) => (
              <li
                key={task.id}
                className="flex items-baseline gap-2 text-body-sm"
                title={task.instruction}
              >
                <span className="w-5 shrink-0 text-right font-mono text-caption text-fg-faint">
                  {index + 1}
                </span>
                <span className="truncate text-fg">{task.title}</span>
              </li>
            ))}
          </ol>
        </header>

        <Panel
          label={t`Participants`}
          title={<Trans>Participants</Trans>}
          actions={
            <>
              <Link to="/study" className={buttonVariants({ size: "sm" })}>
                <Trans>Open the participant page</Trans>
              </Link>
            </>
          }
        >
          {studyWorkspace.outside ? (
            <div className="border-b border-line px-5 py-4">
              <StudyWorkspaceNotice state={studyWorkspace}>
                <Trans>
                  Study results live in {studyWorkspace.name}. You are in another workspace, so the
                  participants and results of the study are not listed here. Switch to see them.
                </Trans>
              </StudyWorkspaceNotice>
            </div>
          ) : null}
          <div className="border-b border-line px-5 py-4">
            <PrepareParticipant />
          </div>
          <ConsoleParticipants />
        </Panel>

        <Panel label={t`Analysis`} title={<Trans>Analysis</Trans>}>
          <div className="px-5 py-4">
            <StudyResultsPanel />
          </div>
        </Panel>

        <Panel
          label={t`Run a session`}
          title={<Trans>Run a session in this browser</Trans>}
          description={
            <Trans>
              The older moderated runner. It opens each task in a second window and keeps its
              sessions in this browser only.
            </Trans>
          }
        >
          <div className="grid gap-4 px-5 py-4">
            {recorderState === "blocked" ? (
              <InlineError data-testid="study-recorder-warning">
                <Trans>
                  The screen recorder did not load. An ad blocker may be blocking it. Sessions will
                  record the pointer and keys only, without the screen.
                </Trans>
              </InlineError>
            ) : null}
            {current === undefined || active === undefined ? (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  className="w-36 font-mono"
                  aria-label={t`Participant code`}
                  value={participant}
                  onChange={(event) => setParticipant(event.target.value)}
                  placeholder={t`P1`}
                />
                <Button onClick={begin}>
                  <Trans>Start session</Trans>
                </Button>
                {active === undefined ? null : (
                  <span className="text-body-sm text-fg-dim" data-testid="study-session-finished">
                    <Trans>Session {active.participant} finished.</Trans>
                  </span>
                )}
              </div>
            ) : (
              <div
                className="grid gap-2 rounded-ctl border border-line bg-surf-section p-4"
                data-testid="study-task-card"
              >
                <p className="text-caption text-fg-dim">
                  {active.participant}
                  {" · "}
                  {active.results.length + 1}/{round.tasks.length}
                </p>
                <h3 className="font-semibold text-fg">{current.title}</h3>
                <p className="text-body text-fg">{current.instruction}</p>
                <p className="font-mono text-fg tabular-nums" data-testid="study-timer">
                  {timerText(taskStart === null ? 0 : elapsed, current.targetSeconds)}
                </p>
                <div className="flex flex-wrap gap-2">
                  {taskStart === null ? (
                    <>
                      <Button variant="primary" onClick={startTask}>
                        <Trans>Start task</Trans>
                      </Button>
                      <Button
                        onClick={() => {
                          recorder.current?.mark(current.id, "start");
                          recorder.current?.mark(current.id, "end", "skipped");
                          commit(
                            recordResult(state, active.id, {
                              taskId: current.id,
                              startedAt: stamp(),
                              endedAt: stamp(),
                              outcome: "skipped",
                            }),
                          );
                        }}
                      >
                        <Trans>Skip</Trans>
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button variant="primary" onClick={() => finish("done")}>
                        <Trans>Done</Trans>
                      </Button>
                      <Button onClick={() => finish("gave-up")}>
                        <Trans>Gave up</Trans>
                      </Button>
                    </>
                  )}
                  {startPath === undefined ? null : (
                    <a
                      className={buttonVariants({})}
                      href={startPath}
                      target={taskWindowName}
                      onClick={(event) => {
                        event.preventDefault();
                        taskWindow.current = window.open(startPath, taskWindowName);
                        recorder.current?.attach(taskWindow.current);
                      }}
                    >
                      <Trans>Open start screen</Trans>
                    </a>
                  )}
                </div>
                {current.check === undefined ? null : (
                  <p className="text-body-sm text-fg-dim" data-testid="study-auto-check">
                    <Trans>Ends by itself when the task screen shows the goal.</Trans>
                  </p>
                )}
              </div>
            )}

            <div>
              <Button size="sm" onClick={downloadLocal}>
                <Trans>Download this browser's sessions</Trans>
              </Button>
            </div>

            <Table data-testid="study-summary">
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <Trans>Task</Trans>
                  </TableHead>
                  <TableHead className="text-right">
                    <Trans>Answered</Trans>
                  </TableHead>
                  <TableHead className="text-right">
                    <Trans>Done</Trans>
                  </TableHead>
                  <TableHead className="text-right">
                    <Trans>Median seconds</Trans>
                  </TableHead>
                  <TableHead className="text-right">
                    <Trans>Blocked</Trans>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {round.tasks.map((task, index) => (
                  <TableRow key={task.id} data-testid={`study-row-${task.id}`}>
                    <TableCell className="whitespace-normal text-fg">{task.title}</TableCell>
                    <TableCell kind="number">{summary[index]?.sessions ?? 0}</TableCell>
                    <TableCell kind="number">{summary[index]?.completed ?? 0}</TableCell>
                    <TableCell kind="number">{summary[index]?.medianSeconds ?? "-"}</TableCell>
                    <TableCell kind="number">{summary[index]?.blocked ?? 0}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {localSessions.length === 0 ? null : (
              <ul className="grid gap-1.5 text-body-sm text-fg-dim">
                {localSessions.map((session) => (
                  <li key={session.id} className="flex flex-wrap items-center gap-2">
                    <Button
                      size="xs"
                      data-testid={`study-replay-${session.id}`}
                      onClick={() => void showReplay(session.id)}
                    >
                      <Trans>Replay</Trans>
                    </Button>
                    <span className="font-mono text-fg">{session.participant}</span>
                    {session.results
                      .map(
                        (result) =>
                          `${result.taskId} ${durationSeconds(result)}s ${result.outcome}${result.auto ? " (auto)" : ""}`,
                      )
                      .join(", ")}
                    {session.final?.susScore == null ? null : (
                      <span data-testid="study-sus-score">
                        <Trans> · SUS {session.final.susScore}</Trans>
                      </span>
                    )}
                    {session.blocks.length === 0 ? null : (
                      <span data-testid="study-block-log">{blockLine(session.blocks)}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {replay === null ? null : (
              <ReplayPanel
                key={replay.sessionId}
                {...replay.recording}
                tasks={round.tasks}
                session={state.sessions.find((session) => session.id === replay.sessionId)}
              />
            )}
          </div>
        </Panel>

        <Panel label={t`Task set`} title={<Trans>Task set</Trans>}>
          <div className="grid gap-3 px-5 py-4">
            <Textarea
              className="min-h-64 font-mono text-body-sm"
              aria-label={t`Task set JSON`}
              value={draft}
              readOnly={frozen}
              onChange={(event) => setDraft(event.target.value)}
            />
            {error === null ? null : <InlineError data-testid="study-error">{error}</InlineError>}
            <div className="flex gap-2">
              <Button onClick={saveTasks}>
                <Trans>Save tasks</Trans>
              </Button>
              <Button onClick={nextRound}>
                <Trans>Start next round</Trans>
              </Button>
            </div>
          </div>
        </Panel>
      </div>
    </main>
  );
}

function Panel(props: {
  label: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className="overflow-hidden rounded-[14px] border border-line bg-surf-panel"
      aria-label={props.label}
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5">
        <div className="grid grow gap-0.5">
          <h2 className="font-semibold text-body text-fg">{props.title}</h2>
          {props.description === undefined ? null : (
            <p className="text-body-sm text-fg-dim">{props.description}</p>
          )}
        </div>
        {props.actions === undefined ? null : (
          <div className="flex flex-wrap gap-2">{props.actions}</div>
        )}
      </header>
      {props.children}
    </section>
  );
}
