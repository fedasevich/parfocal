import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Kbd } from "@parfocal/ui/components/kbd";
import { Loader } from "@parfocal/ui/components/loader";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { Switch } from "@parfocal/ui/components/switch";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type ReplayTask, replayTasks } from "../console-model.ts";
import type { StudySession, StudyTask } from "../study-model.ts";
import { captureHead, ownStyles } from "./head-capture.ts";
import type { PartLoader } from "./picture-cache.ts";
import { ReplayTimeline } from "./replay-timeline.tsx";
import type { PicturesState, ScreenPlayer } from "./screen-player.ts";
import { SlideMap } from "./slide-map.tsx";
import {
  clockText,
  idleStretches,
  keysAt,
  type Segment,
  segmentAt,
  segmentsOf,
  skipIdle,
} from "./timeline-model.ts";
import {
  clickTimes,
  cursorAt,
  deadClicks,
  documentHtml,
  durationOf,
  hasFrames,
  hasScreen,
  inlineHead,
  linkHrefs,
  pointerTrail,
  recentClick,
  reloads,
  screenAt,
  silentControlClicks,
  slideInView,
  type TraceEvent,
  type TrailPoint,
  trailMs,
  wireframeAt,
} from "./trace-model.ts";

const tickMs = 50;

function PointerTrail(props: {
  points: TrailPoint[];
  time: number;
  whole: boolean;
  width: number;
  height: number;
  scale: number;
}) {
  const { points, time, whole, width, height, scale } = props;
  const unit = 1 / Math.max(scale, 0.1);
  const fade = (at: number) => (whole ? 0.85 : Math.max(0.1, 1 - (time - at) / trailMs));
  return (
    <svg
      className="pointer-events-none absolute inset-0"
      width={width * scale}
      height={height * scale}
      viewBox={`0 0 ${width} ${height}`}
      data-testid="replay-trail"
      data-mode={whole ? "task" : "recent"}
      data-count={points.length}
      data-points={points.map((point) => `${point.x},${point.y}`).join(" ")}
      aria-hidden="true"
    >
      {points.slice(1).map((point, index) => {
        const previous = points[index] as TrailPoint;
        return (
          <line
            key={`${point.at}-${point.click}-${point.x}-${point.y}`}
            x1={previous.x}
            y1={previous.y}
            x2={point.x}
            y2={point.y}
            stroke="var(--accent)"
            strokeWidth={3 * unit}
            strokeLinecap="round"
            strokeOpacity={fade(point.at)}
          />
        );
      })}
      {points
        .filter((point) => point.click)
        .map((point) => (
          <circle
            key={`click-${point.at}-${point.x}-${point.y}`}
            cx={point.x}
            cy={point.y}
            r={7 * unit}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2 * unit}
            strokeOpacity={fade(point.at)}
            data-testid="replay-trail-click"
          />
        ))}
    </svg>
  );
}

const sameOrigin = (href: string) =>
  URL.canParse(href) && new URL(href).origin === window.location.origin;

async function fetchCss(href: string): Promise<[string, string] | undefined> {
  try {
    const response = await fetch(href, { credentials: "same-origin" });
    const css = response.headers.get("content-type")?.includes("text/css") ?? false;
    return response.ok && css ? [href, await response.text()] : undefined;
  } catch {
    return undefined;
  }
}

function useStyles(events: TraceEvent[]) {
  const own = useMemo(() => ownStyles(document), []);
  const ownCss = useMemo(() => [...own.values()].join("\n"), [own]);
  const [fetched, setFetched] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    const missing = linkHrefs(events).filter((href) => !own.has(href) && sameOrigin(href));
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(missing.map(fetchCss)).then((entries) => {
      if (!cancelled) setFetched(new Map(entries.filter((entry) => entry !== undefined)));
    });
    return () => {
      cancelled = true;
    };
  }, [events, own]);
  const styles = useMemo(() => new Map([...own, ...fetched]), [own, fetched]);
  return [styles, ownCss] as const;
}

function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function usePlayer(
  events: TraceEvent[],
  loadPart: PartLoader,
  enabled: boolean,
  resized: (w: number, h: number) => void,
) {
  const host = useRef<HTMLDivElement | null>(null);
  const [player, setPlayer] = useState<ScreenPlayer | null>(null);
  const [failed, setFailed] = useState(false);
  const [pictures, setPictures] = useState<PicturesState>("shown");
  useEffect(() => {
    const root = host.current;
    if (!enabled || root === null) return;
    let made: ScreenPlayer | undefined;
    let cancelled = false;
    import("./screen-player.ts").then(
      (module) => {
        if (cancelled) return;
        made = module.createScreenPlayer(root, events, loadPart, {
          resized,
          pictures: setPictures,
        });
        setPlayer(made);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      made?.destroy();
      root.replaceChildren();
      setPlayer(null);
    };
  }, [events, loadPart, enabled, resized]);
  return { host, player, failed, pictures };
}

const speeds = [1, 2, 4, 8];

export function ReplayPanel(props: {
  events: TraceEvent[];
  loadPart: PartLoader;
  tasks: readonly StudyTask[];
  session?: StudySession | undefined;
  heading?: string | undefined;
}) {
  const { t } = useLingui();
  const { events, tasks, session } = props;
  const total = durationOf(events);
  const recorded = useMemo(() => hasScreen(events), [events]);
  const framesPresent = useMemo(() => hasFrames(events), [events]);
  const log = useMemo(() => events.filter((event) => event.k !== "screen"), [events]);
  const [pointerOnly, setPointerOnly] = useState(!recorded && !framesPresent);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [skipping, setSkipping] = useState(true);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const resized = useCallback((width: number, height: number) => setSize({ width, height }), []);
  const { host, player, failed, pictures } = usePlayer(events, props.loadPart, recorded, resized);
  const [stageRef, stageWidth] = useWidth(800);
  const ownHead = useMemo(() => captureHead(document), []);
  const [styles, ownCss] = useStyles(log);
  const [wholePath, setWholePath] = useState(false);
  const latest = useRef(0);

  const steps = useMemo(() => replayTasks(log, session, tasks), [log, session, tasks]);
  const segments = useMemo(() => segmentsOf(steps, total), [steps, total]);
  const idle = useMemo(() => idleStretches(log, total), [log, total]);
  const dead = useMemo(() => deadClicks(log), [log]);
  const silent = useMemo(() => silentControlClicks(log), [log]);
  const reloaded = useMemo(() => reloads(log), [log]);
  const clicks = useMemo(() => clickTimes(log), [log]);

  const move = useCallback((next: number) => {
    latest.current = next;
    setTime(next);
  }, []);

  useEffect(() => {
    if (!playing) player?.show(latest.current);
  }, [player, playing]);

  useEffect(() => {
    if (!playing) return;
    let clock = performance.now();
    player?.play(latest.current, speed);
    const timer = window.setInterval(() => {
      const stamp = performance.now();
      const moved = latest.current + (stamp - clock) * speed;
      clock = stamp;
      let next = player === null ? moved : player.time();
      const after = skipping ? skipIdle(idle, next) : next;
      if (after !== next) player?.play(after, speed);
      next = Math.min(after, total);
      player?.draw(next);
      move(next);
      if (next >= total) setPlaying(false);
    }, tickMs);
    return () => {
      window.clearInterval(timer);
      player?.pause();
    };
  }, [playing, player, speed, skipping, idle, total, move]);

  const seek = (next: number) => {
    move(next);
    if (playing) player?.play(next, speed);
    else player?.show(next);
  };

  const screen = useMemo(() => screenAt(log, time), [log, time]);
  const screenHead = screen.head;
  const head = useMemo(
    () => inlineHead(screenHead.length > 0 ? screenHead : ownHead, styles, ownCss),
    [screenHead, ownHead, styles, ownCss],
  );
  const styled = recorded || head.some((part) => part.startsWith("<style data-href="));
  const wireframe = wireframeAt(log, time);
  const viewportWidth = size?.width ?? screen.load?.w ?? wireframe.width;
  const viewportHeight = size?.height ?? screen.load?.h ?? wireframe.height;
  const scale = stageWidth / viewportWidth;
  const screenFrame = screen.frame;
  const html = useMemo(
    () =>
      pointerOnly || recorded
        ? ""
        : documentHtml(
            { load: undefined, path: "", frame: screenFrame, head },
            window.location.origin,
          ),
    [pointerOnly, recorded, screenFrame, head],
  );
  const cursor = cursorAt(log, time);
  const camera = slideInView(log, time);
  const click = recentClick(log, time);
  const keys = keysAt(log, time);
  const segment = segmentAt(segments, time);
  const current = segment?.task;
  const wholeTask = wholePath && current !== undefined;
  const trail = useMemo(
    () =>
      wholeTask && current !== undefined
        ? pointerTrail(log, current.span.from, current.span.to)
        : pointerTrail(log, Math.max(0, time - trailMs), time),
    [log, wholeTask, current, time],
  );
  const taskCount = tasks.length;
  const recordedTasks = new Set(steps.map((step) => step.taskId)).size;

  const nameOf = (entry: Segment): string => {
    const { task, before, after } = entry;
    if (task !== undefined)
      return task.number > 0 ? t`Task ${task.number}: ${task.title}` : task.title;
    if (before === undefined) return t`Before the first task`;
    if (after === undefined) return t`After the last task`;
    return t`Between task ${before.number} and task ${after.number}`;
  };
  const resultOf = (outcome: string | undefined) =>
    outcome === "done" ? t`Done` : outcome === "gave-up" ? t`Gave up` : t`No result`;
  const previous = steps.findLast((step) => step.span.from < (current?.span.from ?? time));
  const following = steps.find((step) => step.span.from > time);
  const jump = (step: ReplayTask | undefined) => {
    if (step !== undefined) seek(step.span.from);
  };

  return (
    <div className="grid gap-4" data-testid="replay-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div
          className="grid min-w-0 gap-1"
          data-testid="replay-task"
          data-task={current?.taskId}
          data-segment={current === undefined ? "gap" : "task"}
        >
          <span className="text-caption font-semibold text-accent" data-testid="replay-segment">
            {current !== undefined && current.number > 0 ? (
              <Trans>
                Task {current.number} of {taskCount}
              </Trans>
            ) : segment === undefined ? null : (
              nameOf(segment)
            )}
          </span>
          <p className="font-semibold text-body text-fg">
            {current?.title ??
              (segment?.after === undefined ? (
                props.heading
              ) : (
                <Trans>Next: {segment.after.title}</Trans>
              ))}
          </p>
          {current === undefined ? null : (
            <p className="max-w-[72ch] text-body-sm text-fg-dim" data-testid="replay-goal">
              {current.goal}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" disabled={previous === undefined} onClick={() => jump(previous)}>
            <Trans>Previous task</Trans>
          </Button>
          <Button size="sm" disabled={following === undefined} onClick={() => jump(following)}>
            <Trans>Next task</Trans>
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid min-w-0 gap-3">
          <div ref={stageRef} className="min-w-0">
            <div
              className="relative overflow-hidden rounded-ctl border border-line bg-surf-field"
              style={{ width: stageWidth, height: viewportHeight * scale }}
              data-testid="replay-stage"
              data-mode={pointerOnly ? "pointer-only" : "screen"}
              data-source={recorded ? "recording" : framesPresent ? "frames" : "log"}
              data-ready={!recorded || player !== null}
              data-styled={styled}
              data-pictures={pictures}
              data-path={screen.path}
              data-frame={recorded || screen.frame !== undefined ? "shown" : "none"}
            >
              {recorded ? (
                <div
                  ref={host}
                  inert
                  className="[&_.replayer-mouse]:hidden [&_iframe]:border-0"
                  style={{
                    width: viewportWidth,
                    height: viewportHeight,
                    transform: `scale(${scale})`,
                    transformOrigin: "0 0",
                    visibility: pointerOnly ? "hidden" : "visible",
                  }}
                  data-testid="replay-screen"
                />
              ) : null}
              {recorded && player === null && !pointerOnly ? (
                <p
                  className="absolute inset-0 grid place-content-center text-body-sm text-fg-dim"
                  role="status"
                >
                  {failed ? (
                    <Trans>The recording did not open. Reload the page to try again.</Trans>
                  ) : (
                    <Trans>Opening the recording</Trans>
                  )}
                </p>
              ) : null}
              {pictures === "loading" && !pointerOnly && player !== null ? (
                <div
                  className="absolute top-3 left-1/2 -translate-x-1/2 rounded-ctl bg-surf-panel p-2 shadow-pop"
                  data-testid="replay-pictures"
                >
                  <Loader label={t`Loading the slide picture`} size="block" />
                </div>
              ) : null}
              {(pictures === "missing" || pictures === "stopped") && !pointerOnly ? (
                <p
                  className="absolute top-3 left-1/2 -translate-x-1/2 rounded-ctl bg-surf-panel px-3 py-1.5 text-body-sm text-fg shadow-pop"
                  role="status"
                  data-testid="replay-pictures"
                >
                  {pictures === "missing" ? (
                    <Trans>This slide picture did not load</Trans>
                  ) : (
                    <Trans>
                      Slide pictures stopped here, the recording reached its limit. The page and the
                      pointer go on.
                    </Trans>
                  )}
                </p>
              ) : null}
              {pointerOnly ? (
                <div
                  className="absolute inset-0 grid content-start gap-1 p-3"
                  data-testid="replay-wireframe"
                >
                  <p className="font-mono text-body-sm text-fg">{wireframe.path}</p>
                  {wireframe.marks.map((mark) => (
                    <span
                      key={`${mark.x}-${mark.y}-${mark.target}`}
                      className="absolute size-2 rounded-full bg-fg-dim"
                      style={{ left: mark.x * scale, top: mark.y * scale }}
                      title={mark.target}
                    />
                  ))}
                </div>
              ) : recorded ? null : (
                <iframe
                  title={t`Replay screen`}
                  inert
                  sandbox=""
                  srcDoc={html}
                  style={{
                    width: viewportWidth,
                    height: viewportHeight,
                    transform: `scale(${scale})`,
                    transformOrigin: "0 0",
                    border: 0,
                    pointerEvents: "none",
                  }}
                />
              )}
              <PointerTrail
                points={trail}
                time={time}
                whole={wholeTask}
                width={viewportWidth}
                height={viewportHeight}
                scale={scale}
              />
              {cursor === undefined ? null : (
                <span
                  className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surf-panel bg-accent shadow-pop"
                  style={{ left: cursor.x * scale, top: cursor.y * scale }}
                  data-testid="replay-cursor"
                />
              )}
              {click === undefined ? null : (
                <span
                  className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent"
                  style={{ left: click.x * scale, top: click.y * scale }}
                  data-testid="replay-click"
                />
              )}
              {keys.length === 0 ? null : (
                <div
                  className="absolute bottom-3 left-3 flex gap-1 rounded-ctl bg-surf-panel p-1.5 shadow-pop"
                  data-testid="replay-keys"
                >
                  {keys.slice(-6).map((entry) => (
                    <Kbd key={`${entry.at}-${entry.key}`}>{entry.key}</Kbd>
                  ))}
                </div>
              )}
            </div>
          </div>

          <ReplayTimeline
            total={total}
            time={time}
            segments={segments}
            current={segment}
            currentName={segment === undefined ? "" : nameOf(segment)}
            nameOf={nameOf}
            clicks={clicks}
            dead={dead}
            reloads={reloaded}
            silentCount={silent.length}
            idle={idle}
            onSeek={seek}
          />

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              variant="primary"
              size="sm"
              className="min-w-16"
              disabled={recorded && player === null && !failed}
              onClick={() => {
                if (time >= total) move(0);
                setPlaying((value) => !value);
              }}
            >
              {playing ? <Trans>Pause</Trans> : <Trans>Play</Trans>}
            </Button>
            <span className="font-mono text-body-sm text-fg tabular-nums" data-testid="replay-time">
              {clockText(time)} / {clockText(total)}
            </span>
            <SegmentedControl
              aria-label={t`Playback speed`}
              value={String(speed)}
              onValueChange={(value) => setSpeed(Number(value))}
              options={speeds.map((value) => ({ value: String(value), label: `${value}×` }))}
            />
            <label className="flex items-center gap-2 text-body-sm text-fg">
              <Switch
                size="sm"
                checked={skipping}
                onCheckedChange={setSkipping}
                data-testid="replay-skip-idle"
              />
              <Trans>Skip idle time</Trans>
            </label>
            <div className="ml-auto flex gap-2">
              {recorded || framesPresent ? (
                <Button size="sm" onClick={() => setPointerOnly((value) => !value)}>
                  {pointerOnly ? <Trans>Show screen</Trans> : <Trans>Pointer only</Trans>}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant={wholeTask ? "selected" : "secondary"}
                aria-pressed={wholeTask}
                disabled={current === undefined}
                data-testid="replay-whole-path"
                onClick={() => setWholePath((value) => !value)}
              >
                <Trans>Whole task path</Trans>
              </Button>
            </div>
          </div>
        </div>

        <div className="grid gap-4">
          {camera === undefined ? null : <SlideMap camera={camera} />}
          {recordedTasks >= taskCount ? null : (
            <p className="text-caption text-fg-dim" data-testid="replay-task-count">
              <Trans>
                This recording holds {recordedTasks} of the {taskCount} tasks, so only those are
                listed.
              </Trans>
            </p>
          )}
          <ol className="grid gap-1" data-testid="replay-chips" aria-label={t`Tasks`}>
            {steps.map((step) => (
              <li key={`${step.taskId}-${step.span.from}`}>
                <button
                  type="button"
                  aria-current={step === current}
                  className={`grid w-full cursor-pointer grid-cols-[1.5rem_minmax(0,1fr)] gap-x-1 rounded-ctl px-2 py-1.5 text-left outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent ${step === current ? "bg-accent-soft" : "hover:bg-surf-section"}`}
                  data-testid={`replay-chip-${step.taskId}`}
                  data-outcome={step.span.outcome ?? "open"}
                  onClick={() => jump(step)}
                >
                  <span className="font-mono text-body-sm text-fg-dim">
                    {step.number > 0 ? step.number : "?"}
                  </span>
                  <span className="truncate text-body-sm font-medium text-fg" title={step.title}>
                    {step.title}
                  </span>
                  <span className="col-start-2 text-caption text-fg-dim tabular-nums">
                    <Trans>
                      {resultOf(step.span.outcome)}, starts {clockText(step.span.from)}, takes{" "}
                      {clockText(step.span.to - step.span.from)}
                    </Trans>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
