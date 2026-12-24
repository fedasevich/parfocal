import { Zone } from "@parfocal/ui/components/zone";
import type { ReactNode } from "react";

export function TimingPanel({
  title,
  lead,
  children,
  testId,
}: {
  title: ReactNode;
  lead?: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <Zone title={title} sub={lead} data-testid={testId}>
      {children}
    </Zone>
  );
}

export function BarRow({
  label,
  share,
  value,
  testId,
  valueTestId,
  barLabel,
}: {
  label: ReactNode;
  share: number;
  value: ReactNode;
  testId?: string;
  valueTestId?: string;
  barLabel?: string;
}) {
  return (
    <li
      className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_5.5rem] items-center gap-3 py-1.5"
      data-testid={testId}
    >
      <span className="truncate text-body-sm text-fg">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-surf-hl">
        <span
          className="block h-full rounded-full bg-[color-mix(in_srgb,var(--fg)_72%,transparent)]"
          style={{ width: `${Math.max(2, Math.min(100, share * 100))}%` }}
          {...(barLabel ? { role: "img", "aria-label": barLabel } : { "aria-hidden": true })}
        />
      </span>
      <span
        className="text-right text-body-sm font-semibold whitespace-nowrap text-fg tabular-nums"
        data-testid={valueTestId}
      >
        {value}
      </span>
    </li>
  );
}
