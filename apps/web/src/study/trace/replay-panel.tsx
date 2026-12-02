import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { replayTasks } from "../console-model.ts";
import type { StudySession, StudyTask } from "../study-model.ts";
import { captureHead } from "./head-capture.ts";
import {
  type CameraSample,
  cameraAt,
  cursorAt,
  deadClicks,
  documentHtml,
  durationOf,
  hasFrames,
  recentClick,
  reloads,
  screenAt,
  silentControlClicks,
  spanAt,
  styledHead,
  type TraceEvent,
  viewBoxOf,
  wireframeAt,
} from "./trace-model.ts";

const stepMs = 100;
const mapWidth = 180;

function CameraMap({ camera }: { camera: CameraSample }) {
  const { t } = useLingui();
  const scale = mapWidth / Math.max(1, camera.w);
  const box = viewBoxOf(camera);
  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-ctl border border-line bg-surf-section"
      style={{ width: mapWidth, height: Math.max(1, camera.h) * scale }}
      role="img"
      aria-label={t`Viewer camera on the slide`}
      data-testid="replay-camera"
      data-slide={camera.slide}
      data-camera={`${camera.x},${camera.y},${camera.zoom}`}
    >
      <span
        className="absolute border-2 border-accent"
        style={{
          left: box.left * scale,
          top: box.top * scale,
          width: Math.max(2, box.width * scale),
          height: Math.max(2, box.height * scale),
        }}
        data-testid="replay-camera-box"
      />
    </div>
  );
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

export function ReplayPanel(props: {
  events: TraceEvent[];
  tasks: readonly StudyTask[];
  session?: StudySession | undefined;
  heading?: string | undefined;
}) {
  const { t } = useLingui();
  const { events, tasks, session } = props;
  const total = durationOf(events);
  const framesPresent = hasFrames(events);
  const [pointerOnly, setPointerOnly] = useState(!framesPresent);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [stageRef, stageWidth] = useWidth(800);
  const ownHead = useMemo(() => captureHead(document), []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setTime((value) => {
        if (value + stepMs >= total) {
          setPlaying(false);
          return total;
        }
        return value + stepMs;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [playing, total]);

  const steps = useMemo(() => replayTasks(events, session, tasks), [events, session, tasks]);
  const dead = useMemo(() => deadClicks(events), [events]);
  const silent = useMemo(() => silentControlClicks(events), [events]);
  const reloaded = useMemo(() => reloads(events), [events]);
  const screen = useMemo(() => screenAt(events, time), [events, time]);
  const head = styledHead(screen, ownHead);
  const styled = head.length > 0;
  const wireframe = wireframeAt(events, time);
  const viewportWidth = screen.load?.w ?? wireframe.width;
  const viewportHeight = screen.load?.h ?? wireframe.height;
  const scale = stageWidth / viewportWidth;
  const html = useMemo(
    () => (pointerOnly ? "" : documentHtml(screen, window.location.origin, ownHead)),
    [pointerOnly, screen, ownHead],
  );
  const atSeconds = Math.round(time / 1000);
  const totalSeconds = Math.round(total / 1000);
  const cursor = cursorAt(events, time);
  const camera = cameraAt(events, time);
  const click = recentClick(events, time);
  const percent = (value: number) => `${total === 0 ? 0 : (value / total) * 100}%`;
  const currentIndex = spanAt(
    steps.map((step) => step.span),
    time,
  );
  const current = steps[currentIndex];
  const taskCount = tasks.length;
  const jump = (index: number) => {
    const step = steps[index];
    if (step === undefined) return;
    setPlaying(false);
    setTime(step.span.from);
  };

  return (
    <div className="grid gap-4" data-testid="replay-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1" data-testid="replay-task" data-task={current?.taskId}>
          <span className="text-caption font-semibold text-accent">
            {current === undefined ? (
              <Trans>Before the first task</Trans>
            ) : current.number > 0 ? (
              <Trans>
                Task {current.number} of {taskCount}
              </Trans>
            ) : (
              current.taskId
            )}
          </span>
          <p className="font-semibold text-body text-fg">{current?.title ?? props.heading}</p>
          {current === undefined ? null : (
            <p className="max-w-[72ch] text-body-sm text-fg-dim" data-testid="replay-goal">
              {current.goal}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" disabled={currentIndex <= 0} onClick={() => jump(currentIndex - 1)}>
            <Trans>Previous task</Trans>
          </Button>
          <Button
            size="sm"
            disabled={currentIndex >= steps.length - 1}
            onClick={() => jump(currentIndex + 1)}
          >
            <Trans>Next task</Trans>
          </Button>
        </div>
      </div>

      <ol className="flex flex-wrap gap-1.5" data-testid="replay-chips" aria-label={t`Tasks`}>
        {steps.map((step, index) => (
          <li key={`${step.taskId}-${step.span.from}`}>
            <Button
              size="xs"
              variant={index === currentIndex ? "selected" : "secondary"}
              data-testid={`replay-chip-${step.taskId}`}
              data-outcome={step.span.outcome ?? "open"}
              title={step.title}
              onClick={() => jump(index)}
            >
              <span className="font-mono">{step.number > 0 ? step.number : "?"}</span>
              <span className="max-w-[14ch] truncate">{step.title}</span>
            </Button>
          </li>
        ))}
      </ol>

      <div
        className="relative h-3 overflow-hidden rounded-full bg-surf-field"
        data-testid="replay-strip"
        data-dead-clicks={dead.length}
        data-silent-control-clicks={silent.length}
        data-reloads={reloaded.length}
      >
        {steps.map((step, index) => (
          <div
            key={`${step.taskId}-${step.span.from}`}
            className={`absolute top-0 h-full border-r border-surf-panel ${index === currentIndex ? "bg-accent" : step.span.outcome === "gave-up" ? "bg-warn" : "bg-fg-faint"}`}
            style={{ left: percent(step.span.from), width: percent(step.span.to - step.span.from) }}
            data-testid={`replay-span-${step.taskId}`}
          />
        ))}
        {dead.map((at) => (
          <span
            key={`dead-${at}`}
            className="absolute top-0 h-full w-1 bg-bad"
            style={{ left: percent(at) }}
            data-testid="replay-dead-click"
          />
        ))}
        {reloaded.map((at) => (
          <span
            key={`reload-${at}`}
            className="absolute top-0 h-full w-1 bg-fg"
            style={{ left: percent(at) }}
            data-testid="replay-reload"
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            if (time >= total) setTime(0);
            setPlaying((value) => !value);
          }}
        >
          {playing ? <Trans>Pause</Trans> : <Trans>Play</Trans>}
        </Button>
        <input
          type="range"
          className="min-w-40 grow accent-[var(--accent)]"
          aria-label={t`Replay position`}
          min={0}
          max={total}
          value={time}
          onChange={(event) => setTime(Number(event.target.value))}
        />
        <span className="font-mono text-body-sm text-fg-dim tabular-nums" data-testid="replay-time">
          <Trans>
            {atSeconds}s / {totalSeconds}s
          </Trans>
        </span>
        {framesPresent ? (
          <Button size="sm" onClick={() => setPointerOnly((value) => !value)}>
            {pointerOnly ? <Trans>Show screen</Trans> : <Trans>Pointer only</Trans>}
          </Button>
        ) : null}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
        <div ref={stageRef} className="min-w-0">
          <div
            className="relative overflow-hidden rounded-ctl border border-line bg-surf-field"
            style={{ width: stageWidth, height: viewportHeight * scale }}
            data-testid="replay-stage"
            data-mode={pointerOnly ? "pointer-only" : "screen"}
            data-styled={styled}
            data-path={screen.path}
          >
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
            ) : (
              <iframe
                title={t`Replay screen`}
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
          </div>
        </div>
        {camera === undefined ? null : (
          <div className="grid content-start gap-2">
            <CameraMap camera={camera} />
            <p className="font-mono text-caption text-fg-dim" data-testid="replay-camera-text">
              <Trans>
                Slide {camera.slide}, centre {camera.x}, {camera.y}, zoom {camera.zoom}
              </Trans>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
