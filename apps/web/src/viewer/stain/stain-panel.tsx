import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { DockCard } from "../inspector-slots.tsx";
import type { CellState, StainMarkName } from "../viewer-engine.ts";
import { StainHistogram } from "./stain-histogram.tsx";
import { cutoffStep, stateHex, widestBand, withBand } from "./stain-rules.ts";
import type { StainCountView } from "./use-stain-count.ts";

const outsideWarning = 0.25;
const missedNucleiPoints = 2;

export function useStateNames(): Readonly<Record<CellState, string>> {
  const { t } = useLingui();
  return {
    negative: t`Negative`,
    undefined: t`Undefined`,
    positive: t`Positive`,
    weak: t`Weak`,
    moderate: t`Moderate`,
    strong: t`Strong`,
    "left-out": t`Left out`,
    unmeasured: t`Not measured`,
  };
}

function StateRow({ state, cells }: { state: CellState; cells: number }) {
  const names = useStateNames();
  return (
    <div className="flex items-center gap-2 text-body-sm">
      <span
        aria-hidden="true"
        className="size-3 shrink-0 rounded-full border border-line-strong"
        style={{ background: stateHex[state] }}
      />
      <dt className="flex-1 text-fg-dim">{names[state]}</dt>
      <dd className="tabular-nums text-fg" data-testid={`stain-${state}`}>
        {cells.toLocaleString("en-GB")}
      </dd>
    </div>
  );
}

const choices: readonly StainMarkName[] = ["positive", "negative", "undefined", "left-out"];

type OnMark = (cell: number, mark: StainMarkName | null) => void;

type Correcting = {
  readonly picked: number | null;
  readonly undefinedCells: readonly number[];
  readonly brush: StainMarkName | null;
  readonly onBrush: (brush: StainMarkName | null) => void;
  readonly onGoTo: (cell: number) => void;
  readonly onMark: OnMark;
};

function UndefinedWalk({ picked, undefinedCells, onGoTo }: Correcting) {
  const { t } = useLingui();
  const count = undefinedCells.length;
  if (count === 0) return null;
  const at = picked === null ? -1 : undefinedCells.indexOf(picked);
  const go = (step: number) => {
    const next = undefinedCells[(at < 0 ? (step > 0 ? 0 : count - 1) : at + step + count) % count];
    if (next !== undefined) onGoTo(next);
  };
  return (
    <div className="flex items-center gap-1 text-body-sm text-fg-dim" data-testid="stain-walk">
      <span className="flex-1 tabular-nums">
        {at < 0 ? (
          <Trans>Look at the undefined cells</Trans>
        ) : (
          <Trans>
            Undefined cell {at + 1} of {count}
          </Trans>
        )}
      </span>
      <Button
        size="sm"
        variant="ghost"
        aria-label={t`Previous undefined cell`}
        onClick={() => go(-1)}
      >
        {t`Previous`}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        aria-label={t`Next undefined cell`}
        onClick={() => go(1)}
      >
        {t`Next`}
      </Button>
    </div>
  );
}

function BrushRow({ brush, onBrush }: Correcting) {
  const { t } = useLingui();
  const names = useStateNames();
  return (
    <div className="grid gap-1.5" data-testid="stain-brush">
      <span className="text-body-sm text-fg-dim">
        <Trans>Draw around cells to set them</Trans>
      </span>
      <fieldset aria-label={t`Draw around cells to set them`} className="flex flex-wrap gap-1">
        {choices.map((choice) => (
          <Button
            key={choice}
            size="sm"
            variant={brush === choice ? "primary" : "secondary"}
            aria-pressed={brush === choice}
            aria-label={t`Draw around cells: ${names[choice]}`}
            onClick={() => onBrush(brush === choice ? null : choice)}
          >
            {names[choice]}
          </Button>
        ))}
      </fieldset>
      {brush === null ? null : (
        <Hint>
          <Trans>Draw a loop on the slide. Hold Space to move the slide, Esc to stop.</Trans>
        </Hint>
      )}
    </div>
  );
}

function PickedMark({
  cell,
  view,
  disabled,
  onMark,
}: {
  cell: number;
  view: StainCountView;
  disabled: boolean;
  onMark: OnMark;
}) {
  const { t } = useLingui();
  const names = useStateNames();
  const mark = view.marks.get(cell);
  return (
    <div className="grid gap-1.5 border-t border-line pt-3" data-testid="stain-picked">
      <span className="text-body-sm text-fg">
        <Trans>Cell {cell}</Trans>
      </span>
      <fieldset aria-label={t`Set cell ${cell} by hand`} className="flex flex-wrap gap-1">
        {choices.map((choice) => (
          <Button
            key={choice}
            size="sm"
            variant={mark === choice ? "primary" : "secondary"}
            aria-pressed={mark === choice}
            disabled={disabled}
            onClick={() => onMark(cell, mark === choice ? null : choice)}
          >
            {names[choice]}
          </Button>
        ))}
      </fieldset>
      <Hint>
        {mark === undefined ? (
          <Trans>The cutoff decides. A choice here stays when the cutoff moves.</Trans>
        ) : (
          <Trans>Set by hand. Press it again to let the cutoff decide.</Trans>
        )}
      </Hint>
    </div>
  );
}

function Share({ view }: { view: StainCountView }) {
  const numbers = view.counted?.numbers;
  if (numbers === undefined) return null;
  const { positiveShare } = numbers;
  return (
    <div className="grid gap-2">
      <p className="text-body text-fg" data-testid="stain-share">
        {positiveShare === null ? (
          <Trans>No cells are counted yet.</Trans>
        ) : (
          <>
            <strong className="text-title tabular-nums">{(positiveShare * 100).toFixed(1)}%</strong>{" "}
            <Trans>of the counted cells are positive</Trans>
          </>
        )}
      </p>
      <dl className="grid gap-1">
        <StateRow state="positive" cells={numbers.positive} />
        <StateRow state="negative" cells={numbers.negative} />
        <StateRow state="undefined" cells={numbers.undefined} />
        {numbers.counts["left-out"] > 0 ? (
          <StateRow state="left-out" cells={numbers.counts["left-out"]} />
        ) : null}
        {numbers.counts.unmeasured > 0 ? (
          <StateRow state="unmeasured" cells={numbers.counts.unmeasured} />
        ) : null}
      </dl>
      {numbers.undefined > 0 ? (
        <Hint>
          <Trans>Undefined cells are not in the percentage.</Trans>
        </Hint>
      ) : null}
    </div>
  );
}

function Cautions({ view }: { view: StainCountView }) {
  const outside = view.state?.brown_outside ?? 0;
  return (
    <div className="grid gap-1.5">
      {outside > outsideWarning ? (
        <p role="status" className="text-body-sm text-warning" data-testid="stain-outside">
          <Trans>
            {Math.round(outside * 100)}% of the brown near the cells lies outside every cell. Check
            that no stained nuclei are missing.
          </Trans>
        </p>
      ) : null}
      <Hint>
        <Trans>
          Counts every cell of the result, also outside the tumor. Missed nuclei can move the
          percentage by about {missedNucleiPoints} points.
        </Trans>
      </Hint>
      <Hint>
        <Trans>
          For stains in the nucleus such as Ki-67, ER and PR. Not for HER2 or PD-L1, which are read
          on the cell membrane.
        </Trans>
      </Hint>
    </div>
  );
}

function Counting({ view, ...correcting }: { view: StainCountView } & Correcting) {
  const { picked, onMark } = correcting;
  const { t } = useLingui();
  const { state, rules, counted } = view;
  if (state === undefined || rules === null) return null;
  if (view.failedToLoad)
    return (
      <p role="alert" className="text-body-sm text-fg">
        <Trans>The stain values could not be loaded. Reload the page to try again.</Trans>
      </p>
    );
  if (counted === null)
    return (
      <Hint>
        <Trans>Loading the stain of each cell</Trans>
      </Hint>
    );
  const locked = state.count.locked_at !== null;
  const still = locked || !state.can_change;
  return (
    <>
      <StainHistogram
        darkness={counted.darkness}
        white={counted.stain.white}
        rules={rules}
        disabled={still}
        onChange={view.move}
        onDone={view.settle}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-fg-dim">
        <span>
          <Trans>
            Positive from{" "}
            <b className="tabular-nums text-fg" data-testid="stain-cutoff">
              {(rules.cutoffs[0] ?? 0).toFixed(2)}
            </b>
          </Trans>
        </span>
        <span className="flex items-center gap-2">
          <Trans>Undefined within</Trans>
          <NumberStepper
            label={t`Width of the undefined band`}
            className="[&_input]:w-9"
            value={rules.undefined}
            min={0}
            max={widestBand}
            step={cutoffStep}
            format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
            disabled={still}
            onValueChange={(next) => next !== null && view.move(withBand(rules, next))}
            onValueCommitted={view.settle}
          />
        </span>
      </div>
      {state.count.revision === 0 && !still ? (
        <Hint>
          <Trans>0.20 is only a start. Move the line until the outlines match what you see.</Trans>
        </Hint>
      ) : null}
      <Share view={view} />
      <UndefinedWalk {...correcting} />
      {picked === null ? null : (
        <PickedMark cell={picked} view={view} disabled={still} onMark={onMark} />
      )}
      {still ? null : <BrushRow {...correcting} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={!view.canUndo || still} onClick={view.undo}>
          {t`Undo cutoff`}
        </Button>
        {state.can_lock ? (
          <Button size="sm" variant="ghost" onClick={() => view.setLocked(!locked)}>
            {locked ? t`Unlock the count` : t`Lock the count`}
          </Button>
        ) : null}
        {locked ? (
          <span className="text-body-sm text-fg-dim" data-testid="stain-locked">
            <Trans>This count is locked.</Trans>
          </span>
        ) : null}
      </div>
      <Cautions view={view} />
    </>
  );
}

function Asking({ view }: { view: StainCountView }) {
  const { state } = view;
  if (state === undefined) return null;
  if (view.measuring)
    return (
      <p role="status" className="text-body-sm text-fg-dim" data-testid="stain-measuring">
        <Trans>Measuring the stain of each cell. You can go on working.</Trans>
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
          <Trans>Reads how brown each nucleus is, then you choose where positive begins.</Trans>
        )}
      </Hint>
      {state.can_change ? (
        <Button size="sm" onClick={view.ask} data-testid="stain-measure">
          {state.status === "failed" ? <Trans>Try again</Trans> : <Trans>Measure the stain</Trans>}
        </Button>
      ) : null}
    </>
  );
}

export function StainPanel({
  name,
  open,
  view,
  onToggle,
  ...correcting
}: {
  name: string;
  open: boolean;
  view: StainCountView;
  onToggle: () => void;
} & Correcting) {
  const { t } = useLingui();
  return (
    <DockCard section="objects" order={open ? -1 : 8}>
      <Zone
        title={<Trans>Stained cells</Trans>}
        aria-label={t`Stained cells in ${name}`}
        data-testid="stain-panel"
        end={
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-label={
              open ? t`Close the count of stained cells` : t`Count stained cells in ${name}`
            }
            onClick={onToggle}
          >
            {open ? t`Close` : t`Count`}
          </Button>
        }
      >
        {!open ? null : view.state?.status === "ready" ? (
          <Counting view={view} {...correcting} />
        ) : (
          <Asking view={view} />
        )}
      </Zone>
    </DockCard>
  );
}
