import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Checkbox } from "@parfocal/ui/components/checkbox";
import { Hint } from "@parfocal/ui/components/zone";
import { useId } from "react";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import type { ClassPaint } from "../class-paint.ts";
import {
  brownAt,
  brownWeights,
  type CellStain,
  type CountRules,
  type StainDirection,
} from "../viewer-engine.ts";
import {
  isGraded,
  sameRules,
  usualBlue,
  usualBrown,
  withClass,
  withGrades,
} from "./stain-rules.ts";

export type RulesControl = {
  readonly rules: CountRules | null;
  readonly counted: {
    readonly stain: CellStain;
    readonly darkness: Float64Array;
  } | null;
  readonly saving: boolean;
  readonly rowOf: (cell: number) => number;
  readonly move: (rules: CountRules) => void;
  readonly settle: () => void;
};

const swatchDensity = 0.6;

function Choice({
  name,
  checked,
  disabled,
  onChange,
}: {
  name: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-h-6 items-center gap-2 text-fg">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next)}
      />
      {name}
    </label>
  );
}

function Swatch({ direction, white }: { direction: StainDirection; white: StainDirection }) {
  return (
    <span
      aria-hidden="true"
      className="size-4 shrink-0 rounded-ctl border border-line-strong"
      style={{ background: `rgb(${brownAt(swatchDensity, direction, white).join(" ")})` }}
    />
  );
}

export function StainOptions({
  view,
  classes,
  picked,
  disabled,
}: {
  view: RulesControl;
  classes: readonly ClassPaint[];
  picked: number | null;
  disabled: boolean;
}) {
  const { t } = useLingui();
  const { rules, counted } = view;
  if (rules === null || counted === null) return null;
  const { stain } = counted;
  const usual = { ...rules, hematoxylin: usualBlue, dab: usualBrown };
  const change = (next: CountRules) => {
    if (brownWeights(next.hematoxylin, next.dab) === null) {
      showUndoToast({ message: t`Those two cells look too alike. Pick a darker brown cell.` });
      return;
    }
    view.move(next);
    view.settle();
  };
  const colorOf = (cell: number): StainDirection | null => {
    const row = view.rowOf(cell);
    if (row < 0 || Number.isNaN(counted.darkness[row] ?? Number.NaN)) return null;
    return [stain.red[row] ?? 0, stain.green[row] ?? 0, stain.blue[row] ?? 0];
  };
  const example = picked === null ? null : colorOf(picked);
  return (
    <details className="text-body-sm" data-testid="stain-options">
      <summary className="cursor-pointer text-fg-dim hover:text-fg">
        <Trans>Counting options</Trans>
      </summary>
      <div className="grid gap-3 pt-2">
        <div className="grid gap-1">
          <Choice
            name={t`Grade positive cells as weak, moderate or strong`}
            checked={isGraded(rules)}
            disabled={disabled}
            onChange={(wanted) => change(withGrades(rules, wanted))}
          />
          <Hint>
            <Trans>
              Gives the H-score, as used for ER and PR. Weak cells count once, moderate twice and
              strong three times. The undefined band is off while grading.
            </Trans>
          </Hint>
        </div>
        {classes.length > 1 ? (
          <fieldset aria-label={t`Classes to count`} className="grid gap-1">
            <span className="text-fg-dim">
              <Trans>Classes to count</Trans>
            </span>
            {classes.map((item, at) => (
              <Choice
                key={item.name}
                name={item.name}
                checked={!rules.classesLeftOut.has(at)}
                disabled={disabled}
                onChange={(wanted) => change(withClass(rules, at, wanted))}
              />
            ))}
          </fieldset>
        ) : null}
        <fieldset aria-label={t`Stain colors`} className="grid gap-1.5">
          <span className="flex items-center gap-2 text-fg-dim">
            <Trans>Stain colors</Trans>
            <Swatch direction={rules.dab} white={stain.white} />
            <Swatch direction={rules.hematoxylin} white={stain.white} />
          </span>
          {example === null ? (
            <Hint>
              <Trans>
                If blue cells count as brown, select a cell on the slide and use it as the example.
              </Trans>
            </Hint>
          ) : (
            <span className="grid grid-cols-2 gap-1">
              <Button
                size="sm"
                variant="secondary"
                disabled={disabled}
                busy={view.saving}
                onClick={() => change({ ...rules, dab: example })}
              >
                {t`Use as brown`}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={disabled}
                busy={view.saving}
                onClick={() => change({ ...rules, hematoxylin: example })}
              >
                {t`Use as blue`}
              </Button>
            </span>
          )}
          {sameRules(rules, usual) ? null : (
            <Button
              size="sm"
              variant="ghost"
              className="justify-self-start"
              disabled={disabled}
              busy={view.saving}
              onClick={() => change(usual)}
            >
              {t`Use the standard colors`}
            </Button>
          )}
        </fieldset>
      </div>
    </details>
  );
}
