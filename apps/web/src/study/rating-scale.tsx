import { RadioGroup, RadioGroupItem } from "@parfocal/ui/components/radio-group";
import type { ReactNode } from "react";

export function RatingScale({
  count,
  value,
  onChange,
  labelledBy,
  low,
  high,
  testId,
}: {
  count: number;
  value: number | null;
  onChange: (value: number) => void;
  labelledBy: string;
  low?: ReactNode;
  high?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="grid gap-1" data-testid={testId}>
      <RadioGroup
        aria-labelledby={labelledBy}
        value={value === null ? "" : String(value)}
        onValueChange={(next) => onChange(Number(next))}
        className="flex w-full justify-between gap-2"
      >
        {Array.from({ length: count }, (_, index) => {
          const option = String(index + 1);
          return (
            <RadioGroupItem
              key={option}
              value={option}
              aria-label={option}
              className="aspect-auto h-10 w-auto min-w-0 flex-1 items-center justify-center rounded-ctl border-line bg-surf-field text-body font-medium text-fg hover:bg-surf-hl data-checked:border-accent-fill data-checked:bg-accent-fill data-checked:text-on-accent"
            >
              {option}
            </RadioGroupItem>
          );
        })}
      </RadioGroup>
      {low === undefined && high === undefined ? null : (
        <div className="flex justify-between text-caption text-fg-dim">
          <span>{low}</span>
          <span>{high}</span>
        </div>
      )}
    </div>
  );
}
