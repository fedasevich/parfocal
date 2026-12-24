import { Trans, useLingui } from "@lingui/react/macro";
import { type KeyboardEvent, type PointerEvent, useRef } from "react";
import { clockText, type Segment, type Stretch } from "./timeline-model.ts";

const smallStepMs = 1000;
const largeStepMs = 10_000;

export function ReplayTimeline(props: {
  total: number;
  time: number;
  segments: readonly Segment[];
  current: Segment | undefined;
  currentName: string;
  nameOf: (segment: Segment) => string;
  clicks: readonly number[];
  dead: readonly number[];
  reloads: readonly number[];
  silentCount: number;
  idle: readonly Stretch[];
  onSeek: (time: number) => void;
}) {
  const { t } = useLingui();
  const { total, time, segments, current, clicks, dead, reloads, idle, onSeek } = props;
  const strip = useRef<HTMLDivElement | null>(null);
  const percent = (value: number) => `${total === 0 ? 0 : (value / total) * 100}%`;

  const seekTo = (event: PointerEvent) => {
    const box = strip.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) return;
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    onSeek(Math.round(share * total));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? largeStepMs : smallStepMs;
    const next = {
      ArrowLeft: time - step,
      ArrowDown: time - step,
      ArrowRight: time + step,
      ArrowUp: time + step,
      PageDown: time - largeStepMs,
      PageUp: time + largeStepMs,
      Home: 0,
      End: total,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onSeek(Math.min(total, Math.max(0, next)));
  };

  return (
    <div className="grid gap-2">
      <div
        ref={strip}
        role="slider"
        tabIndex={0}
        aria-label={t`Replay position`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${clockText(time)}, ${props.currentName}`}
        className="relative h-11 cursor-pointer touch-none select-none rounded-ctl outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent"
        data-testid="replay-strip"
        data-dead-clicks={dead.length}
        data-silent-control-clicks={props.silentCount}
        data-reloads={reloads.length}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          seekTo(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) seekTo(event);
        }}
      >
        <div className="absolute inset-x-0 top-0 h-7 overflow-hidden rounded-ctl bg-surf-field">
          {segments.map((segment) => (
            <div
              key={`${segment.from}-${segment.task?.taskId ?? "gap"}`}
              title={props.nameOf(segment)}
              className={`absolute top-0 grid h-full place-content-center overflow-hidden border-r border-surf-panel font-mono text-caption ${
                segment.task === undefined
                  ? "text-fg-faint"
                  : segment === current
                    ? "bg-accent text-on-accent"
                    : segment.task.span.outcome === "gave-up"
                      ? "bg-warn-soft text-fg"
                      : "bg-track text-fg"
              }`}
              style={{ left: percent(segment.from), width: percent(segment.to - segment.from) }}
              data-testid={
                segment.task === undefined ? "replay-gap" : `replay-span-${segment.task.taskId}`
              }
            >
              {segment.task === undefined || segment.task.number < 1 ? null : segment.task.number}
            </div>
          ))}
          {idle.map((stretch) => (
            <span
              key={`idle-${stretch.from}`}
              className="pointer-events-none absolute bottom-0 h-1 bg-fg-faint"
              style={{ left: percent(stretch.from), width: percent(stretch.to - stretch.from) }}
              data-testid="replay-idle"
            />
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 h-3" aria-hidden="true">
          {clicks.map((at) => (
            <span
              key={`click-${at}`}
              className="absolute top-1 size-1 -translate-x-1/2 rounded-full bg-fg-dim"
              style={{ left: percent(at) }}
              data-testid="replay-mark-click"
            />
          ))}
          {dead.map((at) => (
            <span
              key={`dead-${at}`}
              className="absolute top-0 h-3 w-1 -translate-x-1/2 rounded-full bg-bad"
              style={{ left: percent(at) }}
              data-testid="replay-dead-click"
            />
          ))}
          {reloads.map((at) => (
            <span
              key={`reload-${at}`}
              className="absolute top-0.5 size-2 -translate-x-1/2 rotate-45 bg-fg"
              style={{ left: percent(at) }}
              data-testid="replay-reload"
            />
          ))}
        </div>
        <span
          className="pointer-events-none absolute -top-1 h-9 w-0.5 -translate-x-1/2 rounded-full bg-fg shadow-[0_0_0_1.5px_var(--surf-panel)]"
          style={{ left: percent(time) }}
          data-testid="replay-playhead"
          data-time={Math.round(time)}
        />
      </div>
      <ul
        className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-fg-dim"
        data-testid="replay-legend"
      >
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-3 rounded-[2px] bg-accent" />
          <Trans>Current task</Trans>
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-3 rounded-[2px] bg-track" />
          <Trans>Task</Trans>
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-3 rounded-[2px] bg-warn-soft shadow-[inset_0_0_0_1px_var(--warn)]" />
          <Trans>Gave up</Trans>
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-1 w-3 bg-fg-faint" />
          <Trans>Idle</Trans>
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-1 rounded-full bg-fg-dim" />
          <Trans>Click</Trans>
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-1 rounded-full bg-bad" />
          <Trans>Dead click</Trans>
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2 rotate-45 bg-fg" />
          <Trans>Reload</Trans>
        </li>
      </ul>
    </div>
  );
}
