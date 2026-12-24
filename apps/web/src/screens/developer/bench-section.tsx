import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { DevFigures, DevStatus, DevZone } from "@parfocal/ui/components/developer-drawer";
import { Icon } from "@parfocal/ui/components/icon";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { useState, useSyncExternalStore } from "react";
import type { DebugHandleHost } from "../../debug-handle.ts";
import {
  type BenchmarkLog,
  type BenchmarkRow,
  type BenchmarkValue,
  benchmarkFileName,
  benchmarkLog,
  downloadCsv,
  NoSlideOpen,
  sweepAndLog,
} from "../../lab/pan-sweep.ts";
import { csvColumns } from "./developer-data.ts";

type RunRow = [string, string, string, string, string, string];

function cell(value: BenchmarkValue): string {
  return value === null ? "" : String(value);
}

function nucleiText(value: BenchmarkValue): string {
  if (typeof value !== "number") return cell(value);
  if (value >= 1_000_000) return `${value / 1_000_000}M`;
  if (value >= 1_000) return `${value / 1_000}k`;
  return String(value);
}

function ms(value: BenchmarkValue): string {
  return value === null ? "" : `${value} ms`;
}

export function runRow(row: BenchmarkRow): RunRow {
  return [
    cell(row.renderer),
    nucleiText(row.nuclei),
    cell(row.zoom),
    ms(row.frameP50),
    ms(row.frameP95),
    cell(row.fps),
  ];
}

export function BenchSection({
  route,
  host = globalThis as DebugHandleHost,
  log = benchmarkLog,
}: {
  route: string;
  host?: DebugHandleHost;
  log?: BenchmarkLog;
}) {
  const { t } = useLingui();

  const rows = useSyncExternalStore(log.subscribe, log.rows, log.rows);
  const count = useSyncExternalStore(log.subscribe, log.count, log.count);
  const [status, setStatus] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const last = rows.at(-1);
  const run = async () => {
    const zoom = host.__parfocal?.getCamera?.()?.scale ?? 0;
    setRunning(true);
    setStatus(t`Sweeping 180 steps`);
    try {
      await sweepAndLog(host, zoom, log);
      setStatus(null);
    } catch (error) {
      setStatus(error instanceof NoSlideOpen ? error.message : t`The pan sweep stopped`);
    } finally {
      setRunning(false);
    }
  };
  const shown = rows.map(runRow).map((cells, position) => ({
    run: `run ${position + 1}`,
    cells,
  }));
  return (
    <>
      <DevZone
        title={t`Pan sweep`}
        note={t`Pans a 180-step ellipse at this zoom, then waits 600 ms for tiles to settle.`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" disabled={running} onClick={() => void run()}>
            <Trans>Run pan sweep</Trans>
          </Button>
          <DevStatus live={status !== null}>
            {status ??
              (last === undefined
                ? t`No runs yet on ${route}. Open a slide and run the pan sweep.`
                : t`Last run · ${cell(last.renderer)} · ${nucleiText(last.nuclei)} nuclei · zoom ${cell(last.zoom)}`)}
          </DevStatus>
        </div>
        {last === undefined ? null : (
          <DevFigures
            items={[
              [ms(last.frameP50), "frame p50"],
              [ms(last.frameP95), "frame p95"],
              [cell(last.fps), "fps"],
              [cell(last.tilesResident), "tiles resident"],
            ]}
          />
        )}
      </DevZone>
      <DevZone
        title={t`Runs`}
        end={
          <Button
            size="sm"
            disabled={count === 0}
            onClick={() => downloadCsv(log.csv(), benchmarkFileName(new Date()))}
          >
            <Icon name="download" />
            {plural(count, { one: "Export CSV, # run", other: "Export CSV, # runs" })}
          </Button>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Trans>Renderer</Trans>
              </TableHead>
              {[t`Nuclei`, t`Zoom`, "p50", "p95", "fps"].map((name) => (
                <TableHead key={name} className="text-right">
                  {name}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map(({ run, cells: [name, nuclei, zoom, p50, p95, fps] }) => (
              <TableRow key={run}>
                <TableCell className="font-semibold text-fg">{name}</TableCell>
                <TableCell kind="number">{nuclei}</TableCell>
                <TableCell kind="number">{zoom}</TableCell>
                <TableCell kind="number">{p50}</TableCell>
                <TableCell kind="number">{p95}</TableCell>
                <TableCell kind="number">{fps}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DevZone>
      <DevZone title={t`CSV columns`}>
        <div className="flex flex-wrap gap-1.5">
          {csvColumns.map((column) => (
            <code
              key={column}
              className="rounded-sm bg-chrome-3 px-1.5 py-0.5 font-mono text-caption"
            >
              {column}
            </code>
          ))}
        </div>
      </DevZone>
    </>
  );
}
