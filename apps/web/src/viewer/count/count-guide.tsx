import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Keycap } from "@parfocal/ui/components/keycap";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import type { ClassPaint } from "../class-paint.ts";
import { DockCard } from "../inspector-slots.tsx";
import { StainHistogram } from "../stain/stain-histogram.tsx";
import { StainOptions } from "../stain/stain-options.tsx";
import { cutoffStep, gradeNames, isGraded, widestBand, withBand } from "../stain/stain-rules.ts";
import { useStateNames } from "../stain/state-names.ts";
import { steps } from "./count-tools.ts";
import type { SubmitKind } from "./submit-count-dialog.tsx";
import type { CountSession } from "./use-count-session.ts";
import type { CountToolset } from "./use-count-tools.ts";

function CutoffStep({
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

function UndefinedStep({ open, tools }: { open: number; tools: CountToolset }) {
  if (open === 0)
    return (
      <Hint>
        <Trans>No undefined cells are left.</Trans>
      </Hint>
    );
  return (
    <>
      <Hint>
        <Trans>
          These cells lie close to the cutoff. Setting a state goes on to the next one. You can also
          leave some undefined.
        </Trans>
      </Hint>
      <div className="grid grid-cols-2 gap-1.5">
        <Button onClick={() => tools.walk(-1)}>
          <Trans>Previous</Trans>
          <Keycap size="sm" action="kprev" />
        </Button>
        <Button onClick={() => tools.walk(1)}>
          <Trans>Next</Trans>
          <Keycap size="sm" action="knext" />
        </Button>
      </div>
    </>
  );
}

export function CountGuide({
  session,
  tools,
  classes,
  onForward,
  onSubmit,
}: {
  session: CountSession;
  tools: CountToolset;
  classes: readonly ClassPaint[];
  onForward: () => void;
  onSubmit: (kind: SubmitKind) => void;
}) {
  const { t } = useLingui();
  const { counted, canChange } = session;
  if (counted === null || !canChange) return null;
  const { step } = tools;
  const open = counted.open.length;
  const labels = { cutoff: t`1. Cutoff`, undefined: t`2. Undefined`, finish: t`3. Finish` };
  return (
    <DockCard section="objects" order={-5}>
      <Zone aria-label={t`Steps of the count`} data-testid="count-guide" data-step={step}>
        <SegmentedControl
          fill
          aria-label={t`Steps of the count`}
          value={step}
          onValueChange={(next) => {
            const wanted = steps.find((item) => item === next);
            if (wanted !== undefined) tools.setStep(wanted);
          }}
          options={steps.map((value) => ({ value, label: labels[value] }))}
        />
        {step === "cutoff" ? (
          <CutoffStep
            session={session}
            classes={classes}
            picked={typeof tools.only === "number" ? tools.only : null}
          />
        ) : null}
        {step === "undefined" ? <UndefinedStep open={open} tools={tools} /> : null}
        {step === "finish" ? (
          <Hint>
            {open === 0 ? (
              <Trans>Every counted cell is decided. Submitting locks the count.</Trans>
            ) : (
              <Trans>
                {open.toLocaleString("en-GB")} cells are still undefined. You can submit with them.
              </Trans>
            )}
          </Hint>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={onForward} data-testid="count-forward">
            {step === "cutoff" ? (
              open > 0 ? (
                <Trans>Go to the undefined cells</Trans>
              ) : (
                <Trans>Go to the finish</Trans>
              )
            ) : step === "undefined" ? (
              <Trans>Go to the finish</Trans>
            ) : (
              <Trans>Submit the count</Trans>
            )}
            <Keycap size="sm" action="kstep" />
          </Button>
          {step === "finish" ? (
            <Button variant="ghost" onClick={() => onSubmit("not-countable")}>
              <Trans>Cannot be counted</Trans>
            </Button>
          ) : null}
        </div>
      </Zone>
    </DockCard>
  );
}
