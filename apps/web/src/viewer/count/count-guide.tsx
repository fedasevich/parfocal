import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Keycap } from "@parfocal/ui/components/keycap";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import type { ClassPaint } from "../class-paint.ts";
import { DockCard } from "../inspector-slots.tsx";
import { StainHistogram } from "../stain/stain-histogram.tsx";
import { StainOptions } from "../stain/stain-options.tsx";
import { cutoffStep, gradeNames, isGraded, widestBand, withBand } from "../stain/stain-rules.ts";
import { useStateNames } from "../stain/state-names.ts";
import type { CountSession } from "./use-count-session.ts";

function CutoffControls({
  session,
  classes,
  picked,
}: {
  session: CountSession;
  classes: readonly ClassPaint[];
  picked: number | null;
}) {
  const { t } = useLingui();
  const names = useStateNames();
  const { rules, counted, canChange, move, settle } = session;
  if (rules === null || counted === null) return null;
  return (
    <>
      <Hint>
        <Trans>Move the line until the outlines match what you see.</Trans>
      </Hint>
      <StainHistogram
        darkness={counted.darkness}
        white={counted.stain.white}
        rules={rules}
        disabled={!canChange}
        onChange={move}
        onDone={settle}
      />
      {isGraded(rules) ? (
        <dl className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-fg-dim">
          {gradeNames.map((grade, at) => (
            <div key={grade} className="flex gap-1">
              <dt>
                <Trans>{names[grade]} from</Trans>
              </dt>
              <dd className="m-0 font-medium tabular-nums text-fg">
                {(rules.cutoffs[at] ?? 0).toFixed(2)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="grid gap-2 text-body-sm text-fg-dim">
          <span className="flex items-center justify-between gap-2">
            <span>
              <Trans>
                Positive from darkness{" "}
                <b className="tabular-nums text-fg" data-testid="count-cutoff">
                  {(rules.cutoffs[0] ?? 0).toFixed(2)}
                </b>
              </Trans>
            </span>
            {canChange ? (
              <span className="flex gap-1">
                <Keycap size="sm" action="klower" />
                <Keycap size="sm" action="khigher" />
              </span>
            ) : null}
          </span>
          <span className="flex items-center justify-between gap-2">
            <Trans>Undefined within ±</Trans>
            <NumberStepper
              label={t`Width of the undefined band`}
              className="[&_input]:w-9"
              value={rules.undefined}
              min={0}
              max={widestBand}
              step={cutoffStep}
              format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
              disabled={!canChange}
              onValueChange={(next) => next !== null && move(withBand(rules, next))}
              onValueCommitted={settle}
            />
          </span>
        </div>
      )}
      <StainOptions
        view={{ ...session, saving: false }}
        classes={classes}
        picked={picked}
        disabled={!canChange}
      />
    </>
  );
}

export function CountGuide({
  session,
  classes,
  picked,
  listOpen,
  onList,
}: {
  session: CountSession;
  classes: readonly ClassPaint[];
  picked: number | null;
  listOpen: boolean;
  onList: () => void;
}) {
  const { t } = useLingui();
  const { counted, canChange } = session;
  if (counted === null || !canChange) return null;
  const open = counted.open.length;
  return (
    <DockCard section="objects" order={-5}>
      <Zone title={<Trans>Cutoff</Trans>} aria-label={t`Cutoff`} data-testid="count-guide">
        <CutoffControls session={session} classes={classes} picked={picked} />
        <Button
          className="justify-self-start"
          aria-expanded={listOpen}
          disabled={open === 0 && !listOpen}
          onClick={onList}
          data-testid="count-undefined-list"
        >
          {open === 0 ? (
            <Trans>No undefined cells</Trans>
          ) : listOpen ? (
            <Trans>Hide the undefined cells</Trans>
          ) : (
            <Trans>Look at {open.toLocaleString("en-GB")} undefined cells</Trans>
          )}
        </Button>
      </Zone>
    </DockCard>
  );
}
