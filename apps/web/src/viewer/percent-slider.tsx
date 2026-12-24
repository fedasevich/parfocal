import { Slider } from "@parfocal/ui/components/slider";

export function PercentSlider({
  label,
  value,
  range,
  testId,
  onChange,
}: {
  label: string;
  value: number;
  range: { min: number; max: number; step: number };
  testId: string;
  onChange: (value: number) => void;
}) {
  return (
    <>
      <Slider
        className="min-w-0 flex-1"
        value={value}
        min={range.min}
        max={range.max}
        step={range.step}
        getAriaLabel={() => label}
        onValueChange={(next: number | readonly number[]) =>
          onChange(typeof next === "number" ? next : (next[0] ?? value))
        }
      />
      <span className="w-10 shrink-0 text-right font-mono text-body-sm" data-testid={testId}>
        {value}%
      </span>
    </>
  );
}
