import { Trans, useLingui } from "@lingui/react/macro";
import { useGetTaskTiming } from "@parfocal/api-client";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { StatusTag } from "@parfocal/ui/components/tag";
import { okData, QueryState } from "../placeholder.tsx";
import { CorrectionsCard } from "./corrections-card.tsx";
import { kpiEventsOf } from "./kpi-live.ts";
import { areaMedians, computeKpis, formatKpiValue, type Kpi, type KpiKey } from "./kpi-model.ts";
import { BarRow, TimingPanel } from "./timing-parts.tsx";

const kpiIcons: Record<KpiKey, IconName> = {
  review: "eye",
  sign_out: "check",
  area: "board",
  cell: "flag",
  chrome: "file",
  estimate: "clock",
};

function TargetCell({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  if (kpi.target === null) {
    return <span className="text-body-sm text-fg-faint">{t`No target set`}</span>;
  }
  const limit = t`${formatKpiValue(kpi.target.limit, kpi.unit)} or less`;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {kpi.met === null ? (
        <span className="text-body-sm text-fg-dim">{limit}</span>
      ) : (
        <>
          <StatusTag tone={kpi.met ? "ok" : "warn"}>
            {kpi.met ? t`On target` : t`Over target`}
          </StatusTag>
          <span className="text-body-sm text-fg-faint">{limit}</span>
        </>
      )}
    </span>
  );
}

function KpiRow({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const empty = kpi.samples === 0;
  return (
    <tr className="border-t border-line" data-testid={`kpi-${kpi.key}`}>
      <td className="py-3 pr-4">
        <span className="flex items-center gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-surf-hl text-fg-dim">
            <Icon name={kpiIcons[kpi.key]} size="sm" />
          </span>
          <span className={empty ? "text-fg-dim" : "font-medium text-fg"}>{kpi.label}</span>
        </span>
      </td>
      <td className="py-3 pr-4 text-right tabular-nums" data-testid={`kpi-${kpi.key}-median`}>
        {empty ? (
          <span className="text-body-sm text-fg-faint">{t`No data yet`}</span>
        ) : (
          <span className="text-body font-semibold text-fg">
            {formatKpiValue(kpi.median, kpi.unit)}
          </span>
        )}
      </td>
      <td
        className="py-3 pr-4 text-right text-body-sm text-fg-dim tabular-nums"
        data-testid={`kpi-${kpi.key}-slowest`}
      >
        {empty ? "" : formatKpiValue(kpi.slowest, kpi.unit)}
      </td>
      <td
        className={`py-3 pr-6 text-right text-body-sm tabular-nums ${empty ? "text-fg-faint" : "text-fg-dim"}`}
        data-testid={`kpi-${kpi.key}-samples`}
      >
        {kpi.samples}
      </td>
      <td className="py-3" data-testid={`kpi-${kpi.key}-status`}>
        <TargetCell kpi={kpi} />
      </td>
    </tr>
  );
}

const headCell = "pb-2 text-caption font-medium text-fg-faint";

const areaName = (area: string) => area.charAt(0).toUpperCase() + area.slice(1);

export function TaskTimingPanel() {
  const { t } = useLingui();
  const timing = useGetTaskTiming();
  const events = kpiEventsOf(okData(timing.data)?.events ?? []);
  const kpis = computeKpis(events);
  const ordered = [...kpis.filter((kpi) => kpi.samples > 0), ...kpis.filter((kpi) => !kpi.samples)];
  const areas = areaMedians(events);
  const longestArea = Math.max(0.1, ...areas.map((entry) => entry.minutes));
  return (
    <section className="grid max-w-5xl gap-4" data-testid="kpi-dashboard">
      <p
        className="m-0 flex items-start gap-2 text-body-sm text-fg-dim"
        data-testid="kpi-source"
        data-source={events.length > 0 ? "recorded" : "empty"}
      >
        <Icon name="info" size="sm" className="mt-0.5 shrink-0 text-fg-faint" />
        {events.length > 0
          ? t`Figures from the timing events of people who allow analytics, with no person, case or slide named.`
          : t`No timing recorded yet. Figures appear as people who allow analytics finish tasks.`}
      </p>
      <QueryState label={t`task timing`} isPending={timing.isPending} error={timing.error}>
        <TimingPanel
          title={<Trans>How long the work takes</Trans>}
          lead={
            <Trans>
              The median is the typical time. The slowest tenth shows how long the slow cases take.
            </Trans>
          }
        >
          <div className="overflow-x-auto">
            <table
              className="w-full min-w-[40rem] border-collapse text-left"
              data-testid="kpi-table"
            >
              <thead>
                <tr>
                  <th className={headCell}>
                    <Trans>Measure</Trans>
                  </th>
                  <th className={`${headCell} pr-4 text-right`}>
                    <Trans>Median</Trans>
                  </th>
                  <th className={`${headCell} pr-4 text-right`}>
                    <Trans>Slowest tenth</Trans>
                  </th>
                  <th className={`${headCell} pr-6 text-right`}>
                    <Trans>Samples</Trans>
                  </th>
                  <th className={headCell}>
                    <Trans>Target</Trans>
                  </th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((kpi) => (
                  <KpiRow key={kpi.key} kpi={kpi} />
                ))}
              </tbody>
            </table>
          </div>
        </TimingPanel>
        <div className="grid gap-4 lg:grid-cols-2">
          <TimingPanel
            title={<Trans>Time per area visit</Trans>}
            lead={<Trans>Median time spent in each part of the app on one visit.</Trans>}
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
      </QueryState>
    </section>
  );
}
