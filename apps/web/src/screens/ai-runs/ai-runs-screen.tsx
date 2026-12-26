import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getExportAiRunsUrl,
  getListAiRunsQueryKey,
  listAiRuns,
  useGetMe,
  useListAiRuns,
  useListProjects,
} from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { FilterChip } from "@parfocal/ui/components/filter-chip";
import { Icon } from "@parfocal/ui/components/icon";
import { PageHeader } from "@parfocal/ui/components/page-header";
import { SearchField } from "@parfocal/ui/components/search-field";
import { SkeletonTableRows } from "@parfocal/ui/components/skeleton-layouts";
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@parfocal/ui/components/tooltip";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { saveResponse } from "../../annotations/slide-export.ts";
import { now } from "../../clock.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { AiRunDrawer } from "./ai-run-drawer.tsx";
import {
  type AiRunColumns,
  type AiRunFilters,
  DEFAULT_DAYS,
  eachOnce,
  exportQuery,
  formatCompute,
  formatDollars,
  hasFilters,
  metaLine,
  modelLabel,
  paramsOf,
  readColumns,
  runsPollMs,
  runsText,
  saveColumns,
  slidesText,
  ungroup,
} from "./ai-runs-model.ts";
import { useColumnsThatFit } from "./columns-that-fit.ts";
import { columnCount, LaunchRows, RunsHead } from "./launch-rows.tsx";
import { RunModelButton } from "./run-model-button.tsx";

const periods = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "0", label: "All time" },
];

export function AiRunsScreen({
  openRun,
  onOpenRun,
}: {
  openRun: string | undefined;
  onOpenRun: (run: string | undefined) => void;
}) {
  const { t } = useLingui();
  const me = okData(useGetMe().data);
  const projects = okData(useListProjects().data) ?? [];
  const userId = me?.user_id ?? "";
  const store = globalThis.localStorage as Storage | undefined;
  const [chosen, setColumnsState] = useState<AiRunColumns | null>(null);
  const shownColumns = chosen ?? readColumns(store, userId);
  const setColumns = (next: AiRunColumns) => {
    setColumnsState(next);
    saveColumns(store, userId, next);
  };
  const [filters, setFilters] = useState<AiRunFilters>({ days: DEFAULT_DAYS });
  const [moreOpen, setMoreOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const params = useMemo(() => paramsOf(filters, now()), [filters]);
  const runs = useInfiniteQuery({
    queryKey: [...getListAiRunsQueryKey(params), "pages"],
    queryFn: ({ pageParam, signal }) => listAiRuns({ ...params, offset: pageParam }, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last) => okData(last)?.next_offset,
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      runsPollMs(query.state.data?.pages.flatMap((found) => okData(found)?.launches ?? []) ?? []),
  });
  const pages = runs.data?.pages.flatMap((found) => okData(found) ?? []) ?? [];
  const page = pages[0];
  const loaded = {
    isPending: runs.isPending,
    isFetching: runs.isFetching,
    isPaused: runs.isPaused,
    errorUpdateCount: runs.errorUpdateCount,
    data: runs.data?.pages[0],
    refetch: runs.refetch,
  };
  const listedLaunches = eachOnce(pages.flatMap((found) => found.launches));
  const loading = runs.isPending;
  const change = (next: Partial<AiRunFilters>) => setFilters((before) => ({ ...before, ...next }));
  const launches = shownColumns.grouped ? listedLaunches : ungroup(listedLaunches);
  const days = filters.days ?? DEFAULT_DAYS;
  const filtered = hasFilters(filters);
  const fit = useColumnsThatFit();
  const columns = { ...shownColumns, fit };
  const span = columnCount(columns);
  const inList = listedLaunches.find((launch) => launch.id === openRun);
  const linked = useListAiRuns(
    { launch_id: openRun ?? "" },
    {
      query: {
        enabled: openRun !== undefined && page !== undefined && inList === undefined,
        refetchInterval: (query) => runsPollMs(okData(query.state.data)?.launches ?? []),
      },
    },
  );
  const drawerLaunch =
    inList ??
    (openRun === undefined || page === undefined
      ? undefined
      : okData(linked.data)?.launches.find((launch) => launch.id === openRun));
  const options = page?.options;
  const exportCsv = async () => {
    setExporting(true);
    setExportFailed(false);
    try {
      const response = await fetch(`${getExportAiRunsUrl()}${exportQuery(params)}`, {
        credentials: "same-origin",
      });
      if (response.ok) await saveResponse(response, "ai-runs.csv");
      else setExportFailed(true);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  };
  const listed = page?.totals.launches ?? 0;
  const toggle = (id: string) =>
    setExpanded((before) => {
      const next = new Set(before);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-(--density-flow-gap) overflow-hidden px-8 pt-5.5 pb-4.5 pl-7">
      <PageHeader
        title={<Trans>AI runs</Trans>}
        leadTestId="ai-runs-meta"
        lead={page ? metaLine(page.totals, days) : " "}
        actions={
          <>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    busy={exporting}
                    disabled={listed === 0}
                    onClick={() => void exportCsv()}
                  />
                }
              >
                <Icon name="download" />
                <Trans>Download run list</Trans>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="end">
                {plural(listed, {
                  one: "The # run shown here, one line per slide, as a CSV file. Results are not included.",
                  other:
                    "The # runs shown here, one line per slide, as a CSV file. Results are not included.",
                })}
              </TooltipContent>
            </Tooltip>
            <RunModelButton projects={projects} picked={filters.project} />
          </>
        }
      />
      {exportFailed ? (
        <Banner
          tone="bad"
          inline
          className="flex-none"
          actions={
            <Button size="sm" busy={exporting} onClick={() => void exportCsv()}>
              <Trans>Try again</Trans>
            </Button>
          }
        >
          <Trans>The run list could not be downloaded. Nothing was saved.</Trans>
        </Banner>
      ) : null}
      <TableCard
        fill
        toolbar={
          <>
            <SearchField
              label={t`Find a run or slide`}
              value={filters.q ?? ""}
              onValueChange={(q) => change({ q })}
            />
            <FilterChip
              label={t`Project`}
              anyLabel="all"
              options={projects.map((project) => ({ value: project.id, label: project.name }))}
              value={filters.project}
              onValueChange={(project) => change({ project })}
            />
            <FilterChip
              label={t`Model`}
              anyLabel="all"
              options={(options?.models ?? []).map((model) => ({
                value: model,
                label: modelLabel(model),
              }))}
              value={filters.model}
              onValueChange={(model) => change({ model })}
            />
            <FilterChip
              label={t`Status`}
              anyLabel="all"
              options={[
                { value: "running", label: t`Running` },
                { value: "done", label: t`Done` },
                { value: "failed", label: t`Failed` },
                { value: "paused", label: t`Paused` },
                { value: "cancelled", label: t`Canceled` },
                { value: "imported", label: t`Imported` },
              ]}
              value={filters.status}
              onValueChange={(status) => change({ status })}
            />
            <FilterChip
              label={t`Started by`}
              anyLabel="anyone"
              options={(options?.people ?? []).map((person) => ({
                value: person.id,
                label: person.id === userId ? t`You` : person.name,
              }))}
              value={filters.by}
              onValueChange={(by) => change({ by })}
            />
            <Button
              size="sm"
              variant="outline"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((open) => !open)}
            >
              <Trans>More filters</Trans>
            </Button>
            {filtered ? (
              <Button size="sm" variant="ghost" onClick={() => setFilters({ days })}>
                <Trans>Clear filters</Trans>
              </Button>
            ) : null}
            <span className="flex-1" />
            <FilterChip
              label={t`Period`}
              options={periods}
              value={String(days)}
              onValueChange={(value) => change({ days: Number(value ?? DEFAULT_DAYS) })}
            />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button size="sm" variant="outline">
                    <Trans>View</Trans>
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <Trans>Show columns</Trans>
                  </DropdownMenuLabel>
                  <DropdownMenuCheckboxItem
                    checked={shownColumns.sourceAndGpu}
                    onCheckedChange={(on) => setColumns({ ...shownColumns, sourceAndGpu: on })}
                  >
                    <Trans>Source and GPU</Trans>
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={shownColumns.compute}
                    onCheckedChange={(on) => setColumns({ ...shownColumns, compute: on })}
                  >
                    <Trans>Compute</Trans>
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={shownColumns.cost}
                    onCheckedChange={(on) => setColumns({ ...shownColumns, cost: on })}
                  >
                    <span className="grid gap-0.5">
                      <Trans>Cost</Trans>
                      <span className="text-caption text-fg-dim">
                        <Trans>Parfocal GPU cost. Off until you turn it on.</Trans>
                      </span>
                    </span>
                  </DropdownMenuCheckboxItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={shownColumns.grouped}
                  onCheckedChange={(on) => setColumns({ ...shownColumns, grouped: on })}
                >
                  <Trans>Group slides by launch</Trans>
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {moreOpen ? (
              <div
                className="flex basis-full flex-wrap items-center gap-2"
                data-testid="more-filters"
              >
                <FilterChip
                  label={t`Folder`}
                  anyLabel="all"
                  options={(options?.folders ?? []).map((folder) => ({
                    value: folder,
                    label: folder,
                  }))}
                  value={filters.folder}
                  onValueChange={(folder) => change({ folder })}
                />
                <FilterChip
                  label={t`Source`}
                  anyLabel="all"
                  options={[
                    { value: "parfocal", label: t`Parfocal GPU` },
                    { value: "lab", label: t`Lab model` },
                    { value: "imported", label: t`Imported file` },
                  ]}
                  value={filters.source}
                  onValueChange={(source) => change({ source })}
                />
                <FilterChip
                  label={t`GPU`}
                  anyLabel="all"
                  options={(options?.gpus ?? []).map((gpu) => ({ value: gpu, label: gpu }))}
                  value={filters.gpu}
                  onValueChange={(gpu) => change({ gpu })}
                />
              </div>
            ) : null}
          </>
        }
        footer={
          <span
            className="flex flex-1 flex-wrap items-center justify-between gap-2"
            data-testid="ai-runs-totals"
          >
            <span>
              {page
                ? t`${runsText(page.totals.launches)}, ${slidesText(page.totals.slides)}, only from the projects you can see`
                : null}
            </span>
            <span className="flex items-center gap-3">
              {runs.hasNextPage ? (
                <Button
                  size="xs"
                  variant="ghost"
                  busy={runs.isFetchingNextPage}
                  onClick={() => void runs.fetchNextPage()}
                >
                  <Trans>Show more runs</Trans>
                </Button>
              ) : null}
              <span className="font-mono tabular-nums">
                {page ? formatCompute(page.totals.gpu_seconds) : null}
                {page && shownColumns.cost && page.totals.cost_dollars !== null
                  ? ` · ${formatDollars(page.totals.cost_dollars)}`
                  : null}
              </span>
            </span>
          </span>
        }
      >
        <Table aria-label={t`AI runs`}>
          <TableHeader>
            <RunsHead columns={columns} />
          </TableHeader>
          <TableBody>
            {launches.map((launch, index) => {
              const key = shownColumns.grouped
                ? launch.id
                : `${launch.id}:${launch.slides[0]?.run_id ?? index}`;
              return (
                <LaunchRows
                  key={key}
                  launch={launch}
                  columns={columns}
                  open={expanded.has(key)}
                  selected={launch.id === openRun}
                  onToggle={() => toggle(key)}
                  onDetails={() => onOpenRun(launch.id)}
                />
              );
            })}
            {loading ? (
              <SkeletonTableRows label={t`Loading AI runs`} rows={5} columns={span} />
            ) : null}
            {failedToLoad(loaded) ? (
              <TableRow>
                <TableCell colSpan={span}>
                  <LoadFailed title={<Trans>AI runs could not load</Trans>} queries={[loaded]} />
                </TableCell>
              </TableRow>
            ) : null}
            {page && launches.length === 0 && filtered ? (
              <TableEmpty
                colSpan={span}
                data-testid="ai-runs-no-match"
                title={t`No AI runs match these filters`}
                action={
                  <Button size="sm" onClick={() => setFilters({ days })}>
                    <Trans>Clear filters</Trans>
                  </Button>
                }
              />
            ) : null}
            {page && launches.length === 0 && !filtered ? (
              <TableEmpty
                colSpan={span}
                data-testid="ai-runs-empty"
                title={days === 0 ? t`No AI runs yet` : t`No AI runs in this period`}
                action={
                  <span className="flex flex-wrap items-center justify-center gap-2">
                    {days === 0 ? null : (
                      <Button size="sm" onClick={() => change({ days: 0 })}>
                        <Trans>Show all time</Trans>
                      </Button>
                    )}
                    <RunModelButton
                      projects={projects}
                      picked={filters.project}
                      variant="default"
                    />
                  </span>
                }
              >
                <Trans>
                  Runs appear here when you run a model on slides or import AI results into a
                  project you can see.
                </Trans>
              </TableEmpty>
            ) : null}
          </TableBody>
        </Table>
      </TableCard>
      {drawerLaunch ? (
        <AiRunDrawer
          key={drawerLaunch.id}
          launch={drawerLaunch}
          costShown={shownColumns.cost}
          onClose={() => onOpenRun(undefined)}
        />
      ) : null}
    </main>
  );
}
