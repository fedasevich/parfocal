import { Trans, useLingui } from "@lingui/react/macro";
import { useGetTaskTiming } from "@parfocal/api-client";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { StatusTag } from "@parfocal/ui/components/tag";
import { cn } from "@parfocal/ui/lib/utils";
import { okData, QueryState } from "../placeholder.tsx";
import { CorrectionsCard } from "./corrections-card.tsx";
import { kpiEventsOf } from "./kpi-live.ts";
import { areaMedians, computeKpis, formatKpiValue, type Kpi, type KpiKey } from "./kpi-model.ts";
import { BarRow, TimingPanel } from "./timing-parts.tsx";

const kpiIcons: Record<KpiKey, IconName> = {
  review: "eye",
  sign_out: "check",
  area: "board",
  cell: "target",
  chrome: "layers",
  estimate: "clock",
};

const at = (value: number, scale: number) => `${Math.min(100, (value / scale) * 100)}%`;

function RangeStrip({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const median = kpi.median ?? 0;
  const slowest = kpi.slowest ?? median;
  const limit = kpi.target?.limit;
  const scale = Math.max(slowest, limit ?? 0, median, 0.0001) * 1.15;
  const tone = kpi.met === null ? "bg-fg-faint" : kpi.met ? "bg-ok" : "bg-warn";
  return (
    <div className="grid gap-1.5">
      <div
        className="relative mx-1.5 h-4"
        role="img"
        aria-label={t`Median ${formatKpiValue(kpi.median, kpi.unit)}, slowest tenth ${formatKpiValue(kpi.slowest, kpi.unit)}`}
      >
        <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-surf-hl" />
        <span
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-[color-mix(in_srgb,var(--fg)_28%,transparent)]"
          style={{
            left: at(median, scale),
            width: `calc(${at(slowest, scale)} - ${at(median, scale)})`,
          }}
        />
        {limit !== undefined ? (
          <span
            className={cn(
              "absolute top-0 h-4 w-[3px] -translate-x-1/2 rounded-full ring-2 ring-surf-panel",
              tone,
            )}
            style={{ left: at(limit, scale) }}
          />
        ) : null}
        <span
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg ring-2 ring-surf-panel"
          style={{ left: at(median, scale) }}
        />
      </div>
      <span className="text-caption text-fg-faint" data-testid={`kpi-${kpi.key}-slowest`}>
        <Trans>Slowest tenth {formatKpiValue(kpi.slowest, kpi.unit)}</Trans>
      </span>
    </div>
  );
}

function MeasureRow({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  return (
    <li
      className="grid grid-cols-1 items-center gap-x-6 gap-y-3 border-t border-line py-4 first:border-t-0 first:pt-1 md:grid-cols-[minmax(0,1fr)_10rem] lg:grid-cols-[minmax(0,15rem)_8rem_minmax(8rem,1fr)_minmax(0,10rem)]"
      data-testid={`kpi-${kpi.key}`}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surf-hl text-fg-dim">
          <Icon name={kpiIcons[kpi.key]} size="sm" />
        </span>
        <span className="min-w-0 font-medium text-fg">{kpi.label}</span>
      </span>
      <span className="grid">
        <span
          className="text-title-sm font-semibold whitespace-nowrap text-fg tabular-nums"
          data-testid={`kpi-${kpi.key}-median`}
        >
          {formatKpiValue(kpi.median, kpi.unit)}
        </span>
        <span className="text-caption whitespace-nowrap text-fg-faint">
          <Trans>
            median of <span data-testid={`kpi-${kpi.key}-samples`}>{kpi.samples}</span>
          </Trans>
        </span>
      </span>
      <RangeStrip kpi={kpi} />
      <span className="grid justify-items-start gap-1" data-testid={`kpi-${kpi.key}-status`}>
        {kpi.target === null ? (
          <span className="text-body-sm text-fg-faint">{t`No target set`}</span>
        ) : (
          <>
            <StatusTag tone={kpi.met ? "ok" : "warn"}>
              {kpi.met ? t`On target` : t`Over target`}
            </StatusTag>
            <span className="text-caption text-fg-faint">
              {t`Target ${formatKpiValue(kpi.target.limit, kpi.unit)} or less`}
            </span>
          </>
        )}
      </span>
    </li>
  );
}

const areaName = (area: string) => area.charAt(0).toUpperCase() + area.slice(1);

export function TaskTimingPanel() {
  const { t } = useLingui();
  const timing = useGetTaskTiming();
  const events = kpiEventsOf(okData(timing.data)?.events ?? []);
  const kpis = computeKpis(events);
  const measured = kpis.filter((kpi) => kpi.samples > 0);
  const waiting = kpis.filter((kpi) => kpi.samples === 0);
  const areas = areaMedians(events);
  const longestArea = Math.max(0.1, ...areas.map((entry) => entry.minutes));
  return (
    <section className="grid max-w-5xl gap-4" data-testid="kpi-dashboard">
      <QueryState label={t`task timing`} isPending={timing.isPending} error={timing.error}>
        <div className="grid gap-4">
          <TimingPanel
            title={<Trans>How long the work takes</Trans>}
            lead={
              <Trans>
                The dot is the typical time, the band runs to the slowest tenth and the tick is the
                target.
              </Trans>
            }
          >
            <div data-testid="kpi-table" className="grid gap-3">
              {measured.length > 0 ? (
                <ul className="m-0 grid list-none p-0">
                  {measured.map((kpi) => (
                    <MeasureRow key={kpi.key} kpi={kpi} />
                  ))}
                </ul>
              ) : null}
              {waiting.length > 0 ? (
                <div className="grid gap-2 border-t border-line pt-3">
                  <span className="text-body-sm text-fg-dim">
                    <Trans>Not measured yet</Trans>
                  </span>
                  <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                    {waiting.map((kpi) => (
                      <li
                        key={kpi.key}
                        data-testid={`kpi-${kpi.key}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-caption text-fg-dim"
                        title={
                          kpi.target
                            ? t`Target ${formatKpiValue(kpi.target.limit, kpi.unit)} or less`
                            : undefined
                        }
                      >
                        <Icon name={kpiIcons[kpi.key]} size="xs" className="text-fg-faint" />
                        {kpi.label}
                        <span className="sr-only" data-testid={`kpi-${kpi.key}-samples`}>
                          0
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <p
              className="m-0 flex items-start gap-2 border-t border-line pt-3 text-body-sm text-fg-dim"
              data-testid="kpi-source"
              data-source={events.length > 0 ? "recorded" : "empty"}
            >
              <Icon name="info" size="sm" className="mt-0.5 shrink-0 text-fg-faint" />
              {events.length > 0
                ? t`Figures from the timing events of people who allow analytics, with no person, case or slide named.`
                : t`No timing recorded yet. Figures appear as people who allow analytics finish tasks.`}
            </p>
          </TimingPanel>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <TimingPanel
              title={<Trans>Time per area visit</Trans>}
              lead={<Trans>Typical time spent in each part of the app on one visit.</Trans>}
              testId="kpi-areas"
            >
              {areas.length === 0 ? (
                <p className="m-0 text-body-sm text-fg-faint">{t`No area visits recorded yet.`}</p>
              ) : (
                <ul className="m-0 grid list-none p-0">
                  {areas.map((entry) => (
                    <BarRow
                      key={entry.area}
                      label={areaName(entry.area)}
                      share={entry.minutes / longestArea}
                      value={formatKpiValue(entry.minutes, "minutes")}
                    />
                  ))}
                </ul>
              )}
            </TimingPanel>
            <CorrectionsCard />
          </div>
        </div>
      </QueryState>
    </section>
  );
}
