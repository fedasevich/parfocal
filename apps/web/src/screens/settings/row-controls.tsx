import { useLingui } from "@lingui/react/macro";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { SegmentedControl, type SegmentOption } from "@parfocal/ui/components/segmented-control";
import { PreviewOption, type SettingPreviewKind } from "@parfocal/ui/components/setting-preview";
import { Slider } from "@parfocal/ui/components/slider";
import type { Range } from "../../devices/calibration.ts";

const options = (pairs: [string, string][], preview?: SettingPreviewKind): SegmentOption[] =>
  pairs.map(([value, label]) => ({
    value,
    label:
      preview === undefined ? label : <PreviewOption kind={preview} option={value} label={label} />,
  }));

export function Segments({
  label,
  value,
  pairs,
  preview,
  onChange,
}: {
  label: string;
  value: string;
  pairs: [string, string][];
  preview?: SettingPreviewKind;
  onChange: (value: string) => void;
}) {
  return (
    <SegmentedControl
      fill
      aria-label={label}
      value={value}
      onValueChange={(next) => onChange(String(next))}
      options={options(pairs, preview)}
    />
  );
}

export function Stepper({
  label,
  value,
  unit,
  range,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  range: Range;
  onChange: (value: number) => void;
}) {
  const { t } = useLingui();

  const step = (delta: number) => onChange(Math.max(range.min, Math.min(range.max, value + delta)));
  return (
    <div className="flex items-center gap-2.5">
      <IconButton
        icon="minus"
        label={t`Lower ${label}`}
        size="sm"
        variant="secondary"
        onClick={() => step(-range.step)}
      />
      <Slider
        className="data-[orientation=horizontal]:w-[180px]"
        min={range.min}
        max={range.max}
        step={range.step}
        value={[value]}
        getAriaLabel={() => label}
        onValueChange={(next: number | readonly number[]) =>
          onChange(typeof next === "number" ? next : (next[0] ?? value))
        }
      />
      <IconButton
        icon="plus"
        label={t`Raise ${label}`}
        size="sm"
        variant="secondary"
        onClick={() => step(range.step)}
      />
      <span className="min-w-10 font-mono text-body-sm text-fg">
        {value}
        {unit}
      </span>
    </div>
  );
}
