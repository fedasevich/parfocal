import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@parfocal/ui/lib/utils";
import { type KeyboardEvent, type PointerEvent, useMemo, useRef } from "react";
import { brownAt, type CountRules, darknessBars, type StainDirection } from "../viewer-engine.ts";
import {
  cutoffStep,
  darkestShown,
  gradeNames,
  isGraded,
  stateHex,
  withCutoff,
} from "./stain-rules.ts";

const barCount = 60;
const stripStops = 12;
const bigStep = 5;
const axisTicks = [0, 0.2, 0.4, 0.6, 0.8, 1, 1.2];

const places = Array.from({ length: barCount }, (_, at) => ({
  at,
  place: ((at / barCount) * darkestShown).toFixed(2),
}));

const percentOf = (value: number) =>
  `${(Math.min(darkestShown, Math.max(0, value)) / darkestShown) * 100}%`;

const keySteps: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: bigStep,
  PageDown: -bigStep,
};

function Handle({
  label,
  value,
  most,
  at,
  disabled,
  testId,
  onMove,
  onDone,
  onGrab,
}: {
  label: string;
  value: number;
  most: number;
  at: number;
  disabled: boolean;
  testId: string;
  onMove: (value: number) => void;
  onDone: () => void;
  onGrab: (event: PointerEvent<HTMLElement>) => void;
}) {
  const onKey = (event: KeyboardEvent) => {
    const step = keySteps[event.key];
    const target = event.key === "Home" ? 0 : event.key === "End" ? most : null;
    if (disabled || (step === undefined && target === null)) return;
    event.preventDefault();
    event.stopPropagation();
    onMove(target ?? value + (step ?? 0) * (event.shiftKey ? bigStep : 1) * cutoffStep);
  };
  return (
    <span
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={most}
      aria-valuenow={value}
      aria-valuetext={value.toFixed(2)}
      aria-disabled={disabled || undefined}
      data-testid={testId}
      onKeyDown={onKey}
      onKeyUp={(event) => {
        if (event.key in keySteps || event.key === "Home" || event.key === "End") onDone();
      }}
      onPointerDown={onGrab}
      style={{ left: percentOf(at) }}
      className={cn(
        "absolute -translate-x-1/2 touch-none outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent",
        disabled ? "cursor-not-allowed" : "cursor-ew-resize",
        "-top-1 bottom-0 w-6 before:absolute before:inset-y-0 before:left-1/2 before:w-0.5 before:-translate-x-1/2 before:bg-fg after:absolute after:-top-0.5 after:left-1/2 after:size-3 after:-translate-x-1/2 after:rounded-full after:border-2 after:border-fg after:bg-chrome",
      )}
    />
  );
}

export function StainHistogram({
  darkness,
  white,
  rules,
  disabled,
  onChange,
  onDone,
}: {
  darkness: Float64Array;
  white: StainDirection;
  rules: CountRules;
  disabled: boolean;
  onChange: (rules: CountRules) => void;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const track = useRef<HTMLDivElement>(null);
  const { bars } = useMemo(() => darknessBars(darkness, barCount, darkestShown), [darkness]);
  const highest = Math.sqrt(Math.max(1, ...bars));
  const cutoff = rules.cutoffs[0] ?? 0;
  const graded = isGraded(rules);
  const labels = graded
    ? [t`Weak from this darkness`, t`Moderate from this darkness`, t`Strong from this darkness`]
    : [t`Positive from this darkness`];
  const strip = useMemo(
    () =>
      Array.from({ length: stripStops + 1 }, (_, at) => {
        const shade = brownAt((at / stripStops) * darkestShown, rules.dab, white);
        return `rgb(${shade.join(" ")})`;
      }).join(", "),
    [rules.dab, white],
  );
  const gradeAt = (value: number) =>
    stateHex[gradeNames[rules.cutoffs.findLastIndex((from) => value >= from)] ?? "negative"];
  const stateAt = (value: number) =>
    graded
      ? gradeAt(value)
      : value < cutoff - rules.undefined
        ? stateHex.negative
        : value >= cutoff + rules.undefined
          ? stateHex.positive
          : stateHex.undefined;
  const grab = (move: (value: number) => CountRules) => (event: PointerEvent<HTMLElement>) => {
    const box = track.current?.getBoundingClientRect();
    if (disabled || event.button !== 0 || box === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    handle.focus();
    handle.setPointerCapture(event.pointerId);
    const follow = (moved: globalThis.PointerEvent) =>
      onChange(move(((moved.clientX - box.left) / box.width) * darkestShown));
    const stop = () => {
      handle.removeEventListener("pointermove", follow);
      handle.removeEventListener("lostpointercapture", stop);
      onDone();
    };
    handle.addEventListener("pointermove", follow);
    handle.addEventListener("lostpointercapture", stop);
  };
  return (
    <div className="grid gap-1 px-2" data-testid="stain-histogram">
      <div ref={track} className="relative h-20">
        <div aria-hidden="true" className="absolute inset-0 flex items-end gap-px">
          {places.map(({ place, at }) => {
            const cells = bars[at] ?? 0;
            return (
              <span
                key={place}
                className="min-w-0 flex-1"
                style={{
                  height: cells === 0 ? 0 : `max(2px, ${(Math.sqrt(cells) / highest) * 100}%)`,
                  background: stateAt(((at + 0.5) / barCount) * darkestShown),
                }}
              />
            );
          })}
        </div>
        {rules.undefined > 0 ? (
          <span
            aria-hidden="true"
            data-testid="stain-band"
            className="absolute inset-y-0 bg-fg/10"
            style={{
              left: percentOf(cutoff - rules.undefined),
              right: `calc(100% - ${percentOf(cutoff + rules.undefined)})`,
            }}
          />
        ) : null}
        {labels.map((label, at) => (
          <Handle
            key={label}
            label={label}
            value={rules.cutoffs[at] ?? 0}
            most={darkestShown}
            at={rules.cutoffs[at] ?? 0}
            disabled={disabled}
            testId="stain-cutoff-handle"
            onMove={(value) => onChange(withCutoff(rules, value, at))}
            onDone={onDone}
            onGrab={grab((value) => withCutoff(rules, value, at))}
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="h-3 rounded-ctl border border-line"
        style={{ background: `linear-gradient(to right, ${strip})` }}
      />
      <div
        aria-hidden="true"
        data-testid="stain-axis"
        className="relative h-4 text-caption text-fg-dim tabular-nums"
      >
        {axisTicks.map((tick) => (
          <span key={tick} className="absolute -translate-x-1/2" style={{ left: percentOf(tick) }}>
            {tick.toFixed(1)}
          </span>
        ))}
      </div>
      <span className="text-center text-caption text-fg-dim">
        <Trans>Darkness of the brown stain</Trans>
      </span>
    </div>
  );
}
