import { Trans, useLingui } from "@lingui/react/macro";
import { Fragment, type KeyboardEvent, type PointerEvent, useMemo, useRef } from "react";
import { clockText, namedGaps, type Segment, type Stretch, timeTicks } from "./timeline-model.ts";

const smallStepMs = 1000;
const largeStepMs = 10_000;

const labelShift = (share: number) => (share < 0.03 ? 0 : share > 0.97 ? 100 : 50);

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
  const ticks = useMemo(() => timeTicks(total), [total]);
  const gaps = useMemo(() => namedGaps(segments), [segments]);
  const letterOf = (segment: Segment) => gaps.find((gap) => gap.segment === segment)?.letter;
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
      <div className="relative h-5" aria-hidden="true">
        <span
          className="absolute rounded-ctl bg-fg px-1.5 font-mono text-caption text-surf-panel tabular-nums"
          style={{ left: percent(time), transform: `translateX(-${percent(time)})` }}
          data-testid="replay-now"
        >
          {clockText(time)}
        </span>
      </div>
      <div
        ref={strip}
        role="slider"
        tabIndex={0}
        aria-label={t`Replay position`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${clockText(time)}, ${props.currentName}`}
        className="relative h-14 cursor-pointer touch-none select-none rounded-ctl outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent"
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
                  ? "text-fg-dim"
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
              {segment.task === undefined
                ? letterOf(segment)
                : segment.task.number < 1
                  ? null
                  : segment.task.number}
            </div>
          ))}
          {idle.map((stretch) => (
            <span
              key={`idle-${stretch.from}`}
              className="pointer-events-none absolute bottom-0 h-2 border border-surf-panel bg-fg-dim"
              style={{ left: percent(stretch.from), width: percent(stretch.to - stretch.from) }}
              data-testid="replay-idle"
            />
          ))}
        </div>
        <div
          className="absolute inset-x-0 top-[2.125rem] h-1.5 overflow-hidden rounded-full bg-track"
          aria-hidden="true"
        >
          <div
            className="h-full bg-fg"
            style={{ width: percent(time) }}
            data-testid="replay-played"
          />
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
          className="pointer-events-none absolute -top-1 h-11 w-0.5 -translate-x-1/2 rounded-full bg-fg shadow-[0_0_0_1.5px_var(--surf-panel)]"
          style={{ left: percent(time) }}
          data-testid="replay-playhead"
          data-time={Math.round(time)}
        />
      </div>
      <div className="relative h-6 font-mono text-caption text-fg-dim" aria-hidden="true">
        {ticks.map((at) => (
          <Fragment key={`tick-${at}`}>
            <span className="absolute top-0 h-1.5 w-px bg-fg-dim" style={{ left: percent(at) }} />
            <span
              className="absolute top-1.5 tabular-nums"
              style={{ left: percent(at), transform: `translateX(-${labelShift(at / total)}%)` }}
              data-testid="replay-tick"
            >
              {clockText(at)}
            </span>
          </Fragment>
        ))}
      </div>
      {gaps.length === 0 ? null : (
        <ul
          className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-fg-dim"
          aria-label={t`Time outside the tasks`}
          data-testid="replay-gap-names"
        >
          {gaps.map(({ letter, segment }) => (
            <li key={letter} className="flex items-center gap-1.5">
              <span className="grid h-4 min-w-4 place-content-center rounded-[2px] bg-surf-field px-1 font-mono text-fg-dim shadow-[inset_0_0_0_1px_var(--line)]">
                {letter}
              </span>
              <span>
                {props.nameOf(segment)}, {clockText(segment.from)} - {clockText(segment.to)}
              </span>
            </li>
          ))}
        </ul>
      )}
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
          <span className="h-1.5 w-3 bg-fg-dim" />
          <Trans>Idle</Trans>
        </li>
        <li className="flex items-center gap-1.5">
          <span className="flex h-1.5 w-6 overflow-hidden rounded-full bg-track">
            <span className="w-3 bg-fg" />
          </span>
          <Trans>Played and not played yet</Trans>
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
