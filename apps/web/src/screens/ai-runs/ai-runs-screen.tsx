import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  type AiLaunch,
  getExportAiRunsUrl,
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
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { FilterChip } from "@parfocal/ui/components/filter-chip";
import { Icon } from "@parfocal/ui/components/icon";
import { SearchField } from "@parfocal/ui/components/search-field";
import { SkeletonTableRows } from "@parfocal/ui/components/skeleton-layouts";
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@parfocal/ui/components/tooltip";
import { cn } from "@parfocal/ui/lib/utils";
import { keepPreviousData } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { saveResponse } from "../../annotations/slide-export.ts";
import { now } from "../../clock.ts";
import { formatClock, formatDayMonth } from "../format.ts";
import { okData } from "../placeholder.tsx";
import { SlideThumb } from "../slide-thumb.tsx";
import { useAiRunActions } from "./ai-run-actions.ts";
import { AiRunDrawer } from "./ai-run-drawer.tsx";
import {
  type AiRunColumns,
  type AiRunFilters,
  computeText,
  costText,
  DEFAULT_DAYS,
  exportQuery,
  formatCompute,
  formatDollars,
  foundText,
  hasFilters,
  launchStatusLook,
  metaLine,
  paramsOf,
  readColumns,
  retryable,
  runLine,
  runName,
  type StatusLook,
  saveColumns,
  slideName,
  slideStatusLook,
} from "./ai-runs-model.ts";
import { RunModelButton } from "./run-model-button.tsx";

const SHOWN_SLIDES = 5;

const toneClass: Record<StatusLook["tone"], string> = {
  running: "text-accent",
  done: "text-ok",
  failed: "text-warn",
  muted: "text-fg-dim",
};

export function startedText(iso: string, at: Date): string {
  const when = new Date(iso);
  const sameDay = when.toDateString() === at.toDateString();
  return sameDay ? `Today ${formatClock(when)}` : `${formatDayMonth(when)} ${formatClock(when)}`;
}

function IconAction({
  icon,
  label,
  title,
  onClick,
  href,
  busy = false,
}: {
  icon: "popout" | "download" | "retry" | "more" | "x-circle" | "next";
  label: string;
  title: string;
  onClick?: () => void;
  href?: string;
  busy?: boolean;
}) {
  if (href !== undefined)
    return (
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={label}
        title={title}
        render={<a href={href} />}
        nativeButton={false}
      >
        <Icon name={icon} />
      </Button>
    );
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={label}
      title={title}
      onClick={onClick}
      busy={busy}
    >
      <Icon name={icon} />
    </Button>
  );
}

function RunMenu({ launch, onDetails }: { launch: AiLaunch; onDetails: () => void }) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t`More actions for ${launch.model_title}`}
            title={t`More`}
          >
            <Icon name="more" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onClick={onDetails}>
          <Icon name="info" />
          <Trans>Open details</Trans>
        </DropdownMenuItem>
        {launch.kind === "model-run" && launch.source !== "imported" ? (
          <DropdownMenuItem onClick={() => actions.runAgain(launch)}>
            <Icon name="retry" />
            <Trans>Run again with these settings</Trans>
          </DropdownMenuItem>
        ) : null}
        {launch.result_set_ids.length > 0 ? (
          <DropdownMenuItem onClick={() => void actions.download(launch)}>
            <Icon name="download" />
            <Trans>Download results</Trans>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void actions.copyLink(launch)}>
          <Icon name="link" />
          <Trans>Copy link</Trans>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Status({ look }: { look: StatusLook }) {
  return <span className={toneClass[look.tone]}>{look.text}</span>;
}

function LaunchStatus({ launch }: { launch: AiLaunch }) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const look = launchStatusLook(launch);
  const failed = retryable(launch);
  if (look.tone === "running") {
    const total = launch.slides.length;
    return (
      <span className="grid w-40 gap-1.25">
        <Status look={look} />
        <span className="block h-1 rounded-sm bg-chrome-3">
          <span
            className="block h-1 rounded-sm bg-accent"
            style={{ width: `${Math.round((100 * launch.done) / Math.max(1, total))}%` }}
          />
        </span>
      </span>
    );
  }
  const found = foundText(launch.cells || null, launch.regions || null);
  return (
    <span className="flex items-center gap-2.5">
      <Status look={look} />
      {look.tone !== "failed" && found ? <span className="text-fg-dim">· {found}</span> : null}
      {failed.length > 0 ? (
        <Button
          size="xs"
          busy={actions.retrying(failed)}
          onClick={() => void actions.retry(launch.project_id, failed)}
          aria-label={t`Retry the failed slides of ${launch.model_title}`}
        >
          <Trans>Retry</Trans>
        </Button>
      ) : null}
    </span>
  );
}

function SlideRows({
  launch,
  columns,
  span,
}: {
  launch: AiLaunch;
  columns: AiRunColumns;
  span: number;
}) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const [shown, setShown] = useState(SHOWN_SLIDES);
  const total = launch.slides.length;
  const more = total - shown;
  return (
    <>
      {launch.slides.slice(0, shown).map((slide) => {
        const name = slideName(slide, total);
        return (
          <TableRow
            key={slide.run_id ?? slide.slide_id}
            className="bg-surf-section"
            data-testid="ai-run-slide"
          >
            <TableCell />
            <TableCell className="pl-5">
              <a
                href={actions.viewerHref(launch, slide)}
                className="flex items-center gap-2.5 text-fg no-underline hover:underline"
              >
                {slide.blinded ? (
                  <span aria-hidden="true" className="h-7.5 w-11 flex-none rounded bg-chrome-3" />
                ) : (
                  <SlideThumb
                    slideId={slide.slide_id}
                    file={slide.name ?? ""}
                    className={cn(
                      "h-7.5 w-11 flex-none rounded object-cover",
                      slide.status === "failed" && "outline-2 outline-warn",
                    )}
                  />
                )}
                <span className="grid gap-0.5">
                  <span className="font-medium">{name}</span>
                  <span className="text-caption text-fg-dim">
                    {slide.blinded ? t`Blinded, no name or image` : (slide.folder ?? "")}
                  </span>
                </span>
              </a>
            </TableCell>
            <TableCell className="text-fg-dim">{foundText(slide.cells, slide.regions)}</TableCell>
            <TableCell>
              <span className="grid gap-1">
                <Status look={slideStatusLook(slide)} />
                {slide.actions.includes("retry") ? (
                  <button
                    type="button"
                    className="w-fit cursor-pointer border-0 bg-transparent p-0 text-caption text-accent hover:underline"
                    onClick={() => void actions.retry(launch.project_id, [slide])}
                  >
                    <Trans>Retry</Trans>
                  </button>
                ) : null}
              </span>
            </TableCell>
            <TableCell className="text-fg-dim">
              {slide.finished_at ? formatClock(new Date(slide.finished_at)) : ""}
            </TableCell>
            {columns.compute ? (
              <TableCell className="text-right font-mono tabular-nums">
                {launch.source === "parfocal" ? formatCompute(slide.gpu_seconds) : ""}
              </TableCell>
            ) : null}
            {columns.cost ? (
              <TableCell className="text-right font-mono tabular-nums">
                {formatDollars(slide.cost_dollars)}
              </TableCell>
            ) : null}
            <TableCell>
              <span className="flex justify-end gap-0.5">
                <IconAction
                  icon="popout"
                  label={t`Open ${name} in the viewer`}
                  title={t`Open in the viewer`}
                  href={actions.viewerHref(launch, slide)}
                />
              </span>
            </TableCell>
          </TableRow>
        );
      })}
      <TableRow className="bg-surf-section">
        <TableCell colSpan={span} className="pl-5">
          <span className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-caption">
            {more > 0 ? (
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-accent hover:underline"
                onClick={() => setShown(total)}
              >
                {t`Show ${more} more slides`}
              </button>
            ) : null}
            {launch.result_set_ids.length > 0 ? (
              <a
                href={actions.viewerHref(launch)}
                className="text-accent no-underline hover:underline"
              >
                {t`Results`} ·{" "}
                {foundText(launch.cells || null, launch.regions || null) ||
                  launch.result_set_ids.length}
              </a>
            ) : null}
            {launch.tasks.length > 0 ? (
              <span className="text-fg-dim">
                <Trans>Used by</Trans>{" "}
                {launch.tasks.map((task, index) => (
                  <Fragment key={task.id}>
                    {index > 0 ? ", " : null}
                    <Link to="/tasks/$taskId" params={{ taskId: task.id }} className="text-fg">
                      {task.name}
                    </Link>
                  </Fragment>
                ))}
              </span>
            ) : null}
            {launch.kind === "model-run" && launch.source !== "imported" ? (
              <Button size="xs" onClick={() => actions.runAgain(launch)}>
                <Trans>Run again</Trans>
              </Button>
            ) : null}
          </span>
        </TableCell>
      </TableRow>
    </>
  );
}

function LaunchRow({
  launch,
  columns,
  open,
  onToggle,
  onDetails,
  span,
}: {
  launch: AiLaunch;
  columns: AiRunColumns;
  open: boolean;
  onToggle: () => void;
  onDetails: () => void;
  span: number;
}) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const total = launch.slides.length;
  const expandable = launch.kind !== "imported" || total > 1;
  const started = launch.on_upload ? t`On upload` : (launch.started_by_name ?? "");
  return (
    <>
      <TableRow data-testid="ai-run-row" data-launch={launch.id}>
        <TableCell className="w-10">
          {expandable ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-expanded={open}
              aria-label={open ? t`Hide ${total} slides` : t`Show ${total} slides`}
              onClick={onToggle}
            >
              <Icon name={open ? "down" : "next"} />
            </Button>
          ) : null}
        </TableCell>
        <TableCell className="whitespace-normal">
          <span className="grid gap-0.5">
            <button
              type="button"
              onClick={onDetails}
              className="w-fit cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-fg hover:underline"
            >
              {runName(launch)}
            </button>
            {columns.sourceAndGpu ? (
              <span className="text-caption text-fg-dim">{runLine(launch)}</span>
            ) : null}
          </span>
        </TableCell>
        <TableCell>
          <Link
            to="/projects/$projectId"
            params={{ projectId: launch.project_id }}
            className="text-fg"
          >
            {launch.project_name}
          </Link>
        </TableCell>
        <TableCell>
          <LaunchStatus launch={launch} />
        </TableCell>
        <TableCell>
          <span className="grid gap-0.5">
            <span>{startedText(launch.started_at, now())}</span>
            <span className="text-caption text-fg-dim">{started}</span>
          </span>
        </TableCell>
        {columns.compute ? (
          <TableCell
            className={cn(
              "text-right",
              launch.source === "imported" ? "text-fg-dim" : "font-mono tabular-nums",
            )}
          >
            {computeText(launch)}
          </TableCell>
        ) : null}
        {columns.cost ? (
          <TableCell className="text-right font-mono tabular-nums">{costText(launch)}</TableCell>
        ) : null}
        <TableCell>
          <span className="flex justify-end gap-0.5">
            <IconAction
              icon="popout"
              label={t`Open ${launch.model_title} in the viewer`}
              title={t`Open in the viewer`}
              href={actions.viewerHref(launch)}
            />
            {launch.result_set_ids.length > 0 ? (
              <IconAction
                icon="download"
                label={t`Download results of ${launch.model_title}`}
                title={t`Download results`}
                onClick={() => void actions.download(launch)}
                busy={actions.downloading(launch)}
              />
            ) : null}
            <RunMenu launch={launch} onDetails={onDetails} />
          </span>
        </TableCell>
      </TableRow>
      {open ? <SlideRows launch={launch} columns={columns} span={span} /> : null}
    </>
  );
}

const ungroup = (launches: AiLaunch[]): AiLaunch[] =>
  launches.flatMap((launch) =>
    launch.slides.length <= 1
      ? [launch]
      : launch.slides.map((slide) => ({
          ...launch,
          slides: [{ ...slide, position: 1 }],
          done: slide.status === "done" ? 1 : 0,
          failed: slide.status === "failed" ? 1 : 0,
          gpu_seconds: slide.gpu_seconds,
          cost_dollars: slide.cost_dollars,
          result_set_ids: slide.result_set_id ? [slide.result_set_id] : [],
        })),
  );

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
  const [columns, setColumnsState] = useState<AiRunColumns | null>(null);
  const shownColumns = columns ?? readColumns(store, userId);
  const setColumns = (next: AiRunColumns) => {
    setColumnsState(next);
    saveColumns(store, userId, next);
  };
  const [filters, setFilters] = useState<AiRunFilters>({ days: DEFAULT_DAYS });
  const [moreOpen, setMoreOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(25);
  const params = useMemo(() => paramsOf(filters, now()), [filters]);
  const runs = useListAiRuns(
    { ...params, limit },
    { query: { placeholderData: keepPreviousData } },
  );
  const page = okData(runs.data);
  const loading = runs.isPending;
  const change = (next: Partial<AiRunFilters>) => setFilters((before) => ({ ...before, ...next }));
  const launches = page ? (shownColumns.grouped ? page.launches : ungroup(page.launches)) : [];
  const days = filters.days ?? DEFAULT_DAYS;
  const filtered = hasFilters(filters);
  const span = 6 + (shownColumns.compute ? 1 : 0) + (shownColumns.cost ? 1 : 0);
  const drawerLaunch = page?.launches.find((launch) => launch.id === openRun);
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
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 text-page-title font-semibold tracking-[-0.01em] text-fg">
            <Trans>AI runs</Trans>
          </h1>
          <p
            className="mt-0.75 mb-0 text-body-sm leading-[1.45] text-fg-dim"
            data-testid="ai-runs-meta"
          >
            {page ? metaLine(page.totals, days) : " "}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
        </div>
      </header>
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
              options={(options?.models ?? []).map((model) => ({ value: model, label: model }))}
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
                ? t`${page.totals.launches} runs, ${page.totals.slides} slides, only from the projects you can see`
                : null}
            </span>
            <span className="flex items-center gap-3">
              {page?.next_offset ? (
                <Button size="xs" variant="ghost" onClick={() => setLimit((before) => before + 25)}>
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
            <TableRow>
              <TableHead className="w-10">
                <span className="sr-only">
                  <Trans>Expand</Trans>
                </span>
              </TableHead>
              <TableHead>
                <Trans>Run</Trans>
              </TableHead>
              <TableHead>
                <Trans>Project</Trans>
              </TableHead>
              <TableHead>
                <Trans>Status</Trans>
              </TableHead>
              <TableHead>
                <Trans>Started</Trans>
              </TableHead>
              {shownColumns.compute ? (
                <TableHead className="text-right">
                  <Trans>Compute</Trans>
                </TableHead>
              ) : null}
              {shownColumns.cost ? (
                <TableHead className="text-right">
                  <Trans>Cost</Trans>
                </TableHead>
              ) : null}
              <TableHead>
                <span className="sr-only">
                  <Trans>Actions</Trans>
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {launches.map((launch, index) => {
              const key = shownColumns.grouped
                ? launch.id
                : `${launch.id}:${launch.slides[0]?.run_id ?? index}`;
              return (
                <LaunchRow
                  key={key}
                  launch={launch}
                  columns={shownColumns}
                  open={expanded.has(key)}
                  onToggle={() => toggle(key)}
                  onDetails={() => onOpenRun(launch.id)}
                  span={span}
                />
              );
            })}
            {loading ? (
              <SkeletonTableRows label={t`Loading AI runs`} rows={5} columns={span} />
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
          launch={drawerLaunch}
          costShown={shownColumns.cost}
          onClose={() => onOpenRun(undefined)}
        />
      ) : null}
    </main>
  );
}
