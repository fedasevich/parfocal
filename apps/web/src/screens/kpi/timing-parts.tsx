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
    <section
      className="grid content-start gap-3 rounded-zone border border-line bg-surf-panel p-4"
      data-testid={testId}
    >
      <header className="grid gap-0.5">
        <h2 className="m-0 text-title-sm font-semibold text-fg">{title}</h2>
        {lead ? <p className="m-0 text-body-sm text-fg-dim">{lead}</p> : null}
      </header>
      {children}
    </section>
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
