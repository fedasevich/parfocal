import { Trans, useLingui } from "@lingui/react/macro";
import { getDownloadStainTableUrl, useGetStainTable } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Loader } from "@parfocal/ui/components/loader";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { useState } from "react";
import { DownloadRegions } from "../../screens/measurements/download-regions.tsx";
import { okData } from "../../screens/placeholder.tsx";
import type { ClassPaint } from "../class-paint.ts";
import { DockCard } from "../inspector-slots.tsx";
import type { CellState, StainMarkName } from "../viewer-engine.ts";
import { StainHistogram } from "./stain-histogram.tsx";
import { StainOptions } from "./stain-options.tsx";
import { cutoffStep, gradeNames, isGraded, stateHex, widestBand, withBand } from "./stain-rules.ts";
import { useStateNames } from "./state-names.ts";
import type { StainCountView } from "./use-stain-count.ts";

const outsideWarning = 0.4;
const missedNucleiPoints = 2;
const regionsShown = 6;

function StateRow({ state, cells }: { state: CellState; cells: number }) {
  const names = useStateNames();
  return (
    <div className="flex items-center gap-2 text-body-sm">
      <span
        aria-hidden="true"
        className="size-3 shrink-0 rounded-full border border-line-strong"
        style={{ background: stateHex[state] }}
      />
      <dt className="flex-1 text-fg-dim">
        {state === "undefined" ? <Trans>Undefined, not counted</Trans> : names[state]}
      </dt>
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
  readonly classes: readonly ClassPaint[];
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
          <Trans>{count} undefined to look at</Trans>
        ) : (
          <Trans>
            Undefined cell {at + 1} of {count}
          </Trans>
        )}
      </span>
      <Button
        size="sm"
        variant="secondary"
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
  const [open, setOpen] = useState(false);
  if (!open && brush === null)
    return (
      <Button
        size="sm"
        variant="secondary"
        className="justify-self-start"
        onClick={() => setOpen(true)}
      >
        {t`Correct an area`}
      </Button>
    );
  return (
    <fieldset
      aria-label={t`Draw around cells`}
      className="grid gap-1.5 rounded-ctl border border-line p-2"
      data-testid="stain-brush"
    >
      <span className="flex items-center justify-between gap-2 text-body-sm text-fg-dim">
        {brush === null ? (
          <Trans>Set the cells inside a loop to</Trans>
        ) : (
          <Trans>Draw a loop on the slide. Space moves the slide.</Trans>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-label={t`Done drawing around cells`}
          onClick={() => {
            onBrush(null);
            setOpen(false);
          }}
        >
          {t`Done`}
        </Button>
      </span>
      <span className="grid grid-cols-2 gap-1">
        {choices.map((choice) => (
          <Button
            key={choice}
            size="sm"
            variant={brush === choice ? "primary" : "secondary"}
            aria-pressed={brush === choice}
            onClick={() => onBrush(brush === choice ? null : choice)}
          >
            {names[choice]}
          </Button>
        ))}
      </span>
    </fieldset>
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
      <fieldset aria-label={t`Set cell ${cell} by hand`} className="grid grid-cols-2 gap-1">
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
          <Trans>Set by the cutoff. Choose a state to fix this cell by hand.</Trans>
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
  const { positiveShare, hScore } = numbers;
  return (
    <div className="grid gap-2">
      <p className="text-body text-fg" data-testid="stain-share">
        {positiveShare === null ? (
          <Trans>No cells are counted yet.</Trans>
        ) : (
          <>
            <strong className="text-title tabular-nums">{(positiveShare * 100).toFixed(1)}%</strong>{" "}
            <Trans>positive on the whole slide</Trans>
          </>
        )}
      </p>
      {hScore === null ? null : (
        <p className="text-body-sm text-fg-dim">
          <Trans>
            H-score{" "}
            <b className="tabular-nums text-fg" data-testid="stain-h-score">
              {Math.round(hScore)}
            </b>{" "}
            of 300
          </Trans>
        </p>
      )}
      <dl className="grid gap-1">
        {hScore === null ? (
          <StateRow state="positive" cells={numbers.positive} />
        ) : (
          gradeNames
            .toReversed()
            .map((grade) => <StateRow key={grade} state={grade} cells={numbers.counts[grade]} />)
        )}
        <StateRow state="negative" cells={numbers.negative} />
        {hScore === null || numbers.undefined > 0 ? (
          <StateRow state="undefined" cells={numbers.undefined} />
        ) : null}
        {numbers.counts["left-out"] > 0 ? (
          <StateRow state="left-out" cells={numbers.counts["left-out"]} />
        ) : null}
        {numbers.counts.unmeasured > 0 ? (
          <StateRow state="unmeasured" cells={numbers.counts.unmeasured} />
        ) : null}
      </dl>
    </div>
  );
}

function GradeCutoffs({ cutoffs }: { cutoffs: readonly number[] }) {
  const names = useStateNames();
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-fg-dim">
      {gradeNames.map((grade, at) => (
        <div key={grade} className="flex gap-1">
          <dt>
            <Trans>{names[grade]} from</Trans>
          </dt>
          <dd className="font-medium tabular-nums text-fg" data-testid={`stain-from-${grade}`}>
            {(cutoffs[at] ?? 0).toFixed(2)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function OnlyNuclei() {
  return (
    <Hint>
      <Trans>
        For stains in the nucleus such as Ki-67, ER and PR. Not for HER2 or PD-L1, which are read on
        the cell membrane.
      </Trans>
    </Hint>
  );
}

function OutsideWarning({ outside }: { outside: number }) {
  if (outside <= outsideWarning) return null;
  return (
    <p role="status" className="text-body-sm text-warn" data-testid="stain-outside">
      <Trans>
        {Math.round(outside * 100)}% of the brown near the cells lies outside every cell. Check that
        no stained nuclei are missing.
      </Trans>
    </p>
  );
}

function About() {
  return (
    <details className="text-body-sm" data-testid="stain-about">
      <summary className="cursor-pointer text-fg-dim hover:text-fg">
        <Trans>What the percentage covers</Trans>
      </summary>
      <div className="grid gap-1.5 pt-1.5">
        <Hint>
          <Trans>
            Every cell of the result counts, also outside the tumor. Draw a region on the slide to
            get its own percentage.
          </Trans>
        </Hint>
        <Hint>
          <Trans>
            Nuclei the model missed can move the percentage by about {missedNucleiPoints} points.
          </Trans>
        </Hint>
        <Hint>
          <Trans>
            Marking ink and dark pigment look like stain. Draw a loop around them and leave those
            cells out.
          </Trans>
        </Hint>
        <OnlyNuclei />
      </div>
    </details>
  );
}

function Regions({ setId }: { setId: string }) {
  const table = okData(useGetStainTable(setId).data);
  if (table === undefined || table.regions.length === 0) return null;
  const more = table.regions.length - regionsShown;
  return (
    <Table className="w-full text-body-sm" data-testid="stain-regions">
      <TableHeader>
        <TableRow>
          <TableHead className="font-normal">
            <Trans>Region</Trans>
          </TableHead>
          <TableHead className="text-right font-normal">
            <Trans>Positive share</Trans>
          </TableHead>
          <TableHead className="text-right font-normal">
            <Trans>Counted cells</Trans>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {table.regions.slice(0, regionsShown).map((row) => (
          <TableRow key={`${row.source}-${row.object}`} className="tabular-nums text-fg">
            <TableCell>{row.object}</TableCell>
            <TableCell className="text-right">
              {row.positive_share === null ? (
                <Trans>No cells</Trans>
              ) : (
                `${(row.positive_share * 100).toFixed(1)}%`
              )}
            </TableCell>
            <TableCell className="text-right">
              {(row.positive + row.negative).toLocaleString("en-GB")}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      {more > 0 ? (
        <TableCaption className="caption-bottom pt-1 text-left text-fg-dim">
          <Trans>{more} more in the CSV file</Trans>
        </TableCaption>
      ) : null}
    </Table>
  );
}

function Counting({
  setId,
  view,
  ...correcting
}: { setId: string; view: StainCountView } & Correcting) {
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
  if (counted === null) return <Loader label={t`Loading the stain of each cell`} />;
  const locked = state.count.locked_at !== null;
  const still = locked || !state.can_change;
  return (
    <>
      <Share view={view} />
      <OutsideWarning outside={state.brown_outside ?? 0} />
      <StainHistogram
        darkness={counted.darkness}
        white={counted.stain.white}
        rules={rules}
        disabled={still}
        onChange={view.move}
        onDone={view.settle}
      />
      {isGraded(rules) ? (
        <GradeCutoffs cutoffs={rules.cutoffs} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-fg-dim">
          <span>
            <Trans>
              Positive from darkness{" "}
              <b className="tabular-nums text-fg" data-testid="stain-cutoff">
                {(rules.cutoffs[0] ?? 0).toFixed(2)}
              </b>
            </Trans>
          </span>
          <span className="flex items-center gap-2">
            <Trans>Undefined within ±</Trans>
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
      )}
      {state.count.revision === 0 && !still ? (
        <Hint>
          <Trans>0.20 is only a start. Move the line until the outlines match what you see.</Trans>
        </Hint>
      ) : null}
      <UndefinedWalk {...correcting} />
      {picked === null || correcting.brush !== null ? null : (
        <PickedMark cell={picked} view={view} disabled={still} onMark={onMark} />
      )}
      {still ? null : <BrushRow {...correcting} />}
      <Regions setId={setId} />
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {view.canUndo && !still ? (
          <Button size="sm" variant="secondary" busy={view.saving} onClick={view.undo}>
            {t`Undo cutoff`}
          </Button>
        ) : null}
        {state.can_lock ? (
          <Button
            size="sm"
            variant="secondary"
            busy={view.locking}
            onClick={() => view.setLocked(!locked)}
          >
            {locked ? t`Unlock the count` : t`Lock the count`}
          </Button>
        ) : null}
        <DownloadRegions url={getDownloadStainTableUrl(setId)} />
        {locked ? (
          <span className="text-body-sm text-fg-dim" data-testid="stain-locked">
            <Trans>This count is locked.</Trans>
          </span>
        ) : null}
      </div>
      <StainOptions view={view} classes={correcting.classes} picked={picked} disabled={still} />
      <About />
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
      <OnlyNuclei />
      {state.can_change ? (
        <Button size="sm" busy={view.asking} onClick={view.ask} data-testid="stain-measure">
          {state.status === "failed" ? <Trans>Try again</Trans> : <Trans>Measure the stain</Trans>}
        </Button>
      ) : null}
    </>
  );
}

export function StainPanel({
  setId,
  name,
  open,
  view,
  onToggle,
  ...correcting
}: {
  setId: string;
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
          <Counting setId={setId} view={view} {...correcting} />
        ) : (
          <Asking view={view} />
        )}
      </Zone>
    </DockCard>
  );
}
