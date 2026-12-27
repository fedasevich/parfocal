import { Trans, useLingui } from "@lingui/react/macro";
import { ChoiceCards } from "@parfocal/ui/components/annotate-task";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import { TokenField } from "@parfocal/ui/components/token-field";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { type CountSetup, type CountWay, defaultCutoff, type TaskData } from "./model.ts";
import { FieldNote, Warn } from "./parts.tsx";
import type { StepProps } from "./steps.tsx";

const lowestCutoff = 0.01;
const highestCutoff = 1.2;

export function useCountWays(): Record<CountWay, { title: string; text: string }> {
  const { t } = useLingui();
  return {
    together: {
      title: t`Together in one count`,
      text: t`Everyone works on the same count and sees each change the others make.`,
    },
    own: {
      title: t`Each on their own`,
      text: t`Each person makes their own count, and nobody sees the others until everyone has submitted.`,
    },
  };
}

export function CountWayCards({
  value,
  onChange,
  locked = false,
}: {
  value: CountWay;
  onChange: (way: CountWay) => void;
  locked?: boolean;
}) {
  const { t } = useLingui();
  const ways = useCountWays();
  return (
    <ChoiceCards
      legend={t`How they count`}
      className="[&>legend]:sr-only"
      value={value}
      onValueChange={(way) => onChange(way as CountWay)}
      choices={(["together", "own"] as const).map((way) => ({
        value: way,
        ...ways[way],
        disabled: locked,
      }))}
    />
  );
}

export function CountWayZone({
  draft,
  people,
  update,
}: Pick<StepProps, "draft" | "update"> & { people: number }) {
  const { t } = useLingui();
  return (
    <Zone
      title={t`How they count`}
      sub={t`Everyone gets every slide. This cannot change once someone has changed a count.`}
    >
      <CountWayCards
        value={draft.count.way}
        onChange={(way) => update((current) => ({ ...current, count: { ...current.count, way } }))}
      />
      {draft.count.way === "own" && people === 1 ? (
        <Warn>
          <Trans>With one person there is nobody to compare with. Pick at least two.</Trans>
        </Warn>
      ) : null}
    </Zone>
  );
}

export function CutoffField({
  value,
  onChange,
  locked = false,
}: {
  value: number;
  onChange: (cutoff: number) => void;
  locked?: boolean;
}) {
  const { t } = useLingui();
  return (
    <div className="grid justify-items-start gap-1.5">
      <NumberStepper
        label={t`Start cutoff`}
        className="[&_input]:w-12"
        value={value}
        min={lowestCutoff}
        max={highestCutoff}
        step={0.01}
        format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
        disabled={locked}
        onValueChange={(next) => onChange(next ?? defaultCutoff)}
      />
      <FieldNote
        help={t`Cells at least this dark start as positive. ${defaultCutoff.toFixed(2)} is the usual start, and people can move it while they count.`}
      />
    </div>
  );
}

export function InsideField({
  value,
  rois,
  onChange,
}: {
  value: CountSetup["inside"];
  rois: TaskData["rois"];
  onChange: (inside: string[]) => void;
}) {
  const { t } = useLingui();
  if (rois.length === 0) {
    return (
      <FieldNote
        help={t`This project has no regions of interest, so every cell on the slide is counted.`}
      />
    );
  }
  return (
    <div className="grid gap-1.5">
      <TokenField
        label={t`Regions of interest`}
        placeholder={t`The whole slide, or add a region`}
        items={rois.map((roi) => ({
          id: roi.key,
          name: roi.key,
          sub: roi.name,
          find: roi.name,
        }))}
        picked={value}
        onPickedChange={onChange}
      />
      <FieldNote
        help={
          value.length > 0
            ? t`Only cells inside these regions are counted.`
            : t`Every cell on the slide is counted. Add a region to stay inside it.`
        }
      />
    </div>
  );
}

export function CountRules({
  count,
  rois,
  started,
  onChange,
}: {
  count: CountSetup;
  rois: TaskData["rois"];
  started: boolean;
  onChange: (count: CountSetup) => void;
}) {
  const { t } = useLingui();
  return (
    <>
      <Zone title={t`How they count`}>
        <CountWayCards
          value={count.way}
          locked={started}
          onChange={(way) => onChange({ ...count, way })}
        />
        {started ? (
          <div data-testid="count-way-locked">
            <Hint>
              <Trans>
                Someone has already changed a count, so the way of counting and the start cutoff are
                fixed. To count another way, duplicate the task.
              </Trans>
            </Hint>
          </div>
        ) : null}
      </Zone>
      <Zone title={t`Start cutoff`}>
        <CutoffField
          value={count.cutoff}
          locked={started}
          onChange={(cutoff) => onChange({ ...count, cutoff })}
        />
      </Zone>
      <Zone title={t`Where to count`}>
        <InsideField
          value={count.inside}
          rois={rois}
          onChange={(inside) => onChange({ ...count, inside })}
        />
      </Zone>
    </>
  );
}

export function CountCheckStep({ draft, data, update }: StepProps) {
  const { t } = useLingui();
  const change = (patch: Partial<CountSetup>) =>
    update((current) => ({ ...current, count: { ...current.count, ...patch } }));
  return (
    <>
      <Zone title={t`Start cutoff`}>
        <CutoffField value={draft.count.cutoff} onChange={(cutoff) => change({ cutoff })} />
      </Zone>
      <Zone title={t`Where to count`}>
        <InsideField
          value={draft.count.inside}
          rois={data.rois}
          onChange={(inside) => change({ inside })}
        />
      </Zone>
    </>
  );
}
