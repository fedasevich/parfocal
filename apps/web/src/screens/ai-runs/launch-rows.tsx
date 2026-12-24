import { Trans, useLingui } from "@lingui/react/macro";
import type { AiLaunch, AiRunSlide } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { TableCell, TableHead, TableRow } from "@parfocal/ui/components/table";
import { TextLink } from "@parfocal/ui/components/text-link";
import { cn } from "@parfocal/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { now } from "../../clock.ts";
import { useRunnableProjects } from "../use-runnable-projects.ts";
import { useAiRunActions } from "./ai-run-actions.ts";
import {
  type AiRunColumns,
  canRunAgain,
  computeText,
  costText,
  failureText,
  formatCompute,
  formatCount,
  formatDollars,
  foundText,
  hasResults,
  isGoing,
  launchFound,
  leadText,
  originText,
  retryable,
  slidesText,
  startedText,
  titleOf,
} from "./ai-runs-model.ts";
import { RunNameDialog } from "./run-name-dialog.tsx";
import { RunProgress, RunStatus, SlideLink, SlideStatus, Thumb, UsedIn } from "./run-parts.tsx";

const SHOWN_SLIDES = 5;

type Fit = { project: boolean; compute: boolean; started: boolean };

export type RunColumns = AiRunColumns & { fit: Fit };

export const columnCount = (columns: RunColumns) =>
  5 +
  Number(columns.fit.project) +
  Number(columns.fit.started) +
  Number(columns.compute && columns.fit.compute) +
  Number(columns.cost);

export function RunsHead({ columns }: { columns: RunColumns }) {
  return (
    <TableRow>
      <TableHead className="w-15">
        <span className="sr-only">
          <Trans>Expand</Trans>
        </span>
      </TableHead>
      <TableHead className={columns.fit.project ? "w-[31%]" : "w-1/2"}>
        <Trans>Run</Trans>
      </TableHead>
      {columns.fit.project ? (
        <TableHead>
          <Trans>Project</Trans>
        </TableHead>
      ) : null}
      {columns.fit.started ? (
        <TableHead>
          <Trans>Started</Trans>
        </TableHead>
      ) : null}
      <TableHead>
        <Trans>Status</Trans>
      </TableHead>
      <TableHead className="text-right">
        <Trans>Results</Trans>
      </TableHead>
      {columns.compute && columns.fit.compute ? (
        <TableHead className="text-right">
          <Trans>Compute</Trans>
        </TableHead>
      ) : null}
      {columns.cost ? (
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
  );
}

function RunActions({ launch, onDetails }: { launch: AiLaunch; onDetails: () => void }) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const runnable = useRunnableProjects();
  const [renaming, setRenaming] = useState(false);
  const title = titleOf(launch);
  return (
    <span className="flex justify-end gap-0.5">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t`Open ${title} in the viewer`}
        title={t`Open in the viewer`}
        render={<a href={actions.viewerHref(launch)} />}
        nativeButton={false}
      >
        <Icon name="popout" />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t`More actions for ${title}`}
              title={t`More`}
              busy={actions.downloading(launch)}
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
          {launch.may_rename ? (
            <DropdownMenuItem onClick={() => setRenaming(true)}>
              <Icon name="pen" />
              <Trans>Rename</Trans>
            </DropdownMenuItem>
          ) : null}
          {canRunAgain(launch) && runnable.has(launch.project_id) ? (
            <DropdownMenuItem onClick={() => actions.runAgain(launch)}>
              <Icon name="retry" />
              <Trans>Run again with these settings</Trans>
            </DropdownMenuItem>
          ) : null}
          {hasResults(launch) ? (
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
      {renaming ? <RunNameDialog launch={launch} onClose={() => setRenaming(false)} /> : null}
    </span>
  );
}

function RetryRun({ launch }: { launch: AiLaunch }) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const runnable = useRunnableProjects();
  const failed = retryable(launch);
  if (failed.length === 0 || !runnable.has(launch.project_id)) return null;
  const title = titleOf(launch);
  return (
    <Button
      size="xs"
      busy={actions.retrying(failed)}
      onClick={() => void actions.retry(launch.project_id, failed)}
      aria-label={t`Retry the failed slides of ${title}`}
    >
      <Trans>Retry</Trans>
    </Button>
  );
}

function ResultsLink({ launch }: { launch: AiLaunch }) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const found = launchFound(launch);
  if (!hasResults(launch))
    return found ? (
      <span className="tabular-nums">{found}</span>
    ) : (
      <span className="text-fg-dim">
        <span aria-hidden="true">-</span>
        <span className="sr-only">
          {isGoing(launch) ? t`No results yet` : t`No results to show`}
        </span>
      </span>
    );
  return (
    <TextLink
      className="whitespace-nowrap tabular-nums"
      render={<a href={actions.viewerHref(launch)} title={t`Open the results in the viewer`} />}
    >
      {found || t`Open results`}
    </TextLink>
  );
}

function SlideRow({
  launch,
  slide,
  columns,
  mixed,
  last,
}: {
  launch: AiLaunch;
  slide: AiRunSlide;
  columns: RunColumns;
  mixed: boolean;
  last: boolean;
}) {
  const { t } = useLingui();
  return (
    <TableRow
      data-testid="ai-run-slide"
      className={cn("bg-surf-section", last ? "border-line-strong" : "border-b-0")}
    >
      <TableCell />
      <TableCell className="py-1.5 whitespace-normal">
        <span className="flex items-center gap-2.5">
          <Thumb slide={slide} />
          <span className="grid min-w-0">
            <SlideLink launch={launch} slide={slide} className="font-medium" />
            <span className="text-caption text-fg-dim">
              {slide.blinded ? t`Blinded, no name or image` : slide.folder}
            </span>
          </span>
        </span>
      </TableCell>
      {columns.fit.project ? <TableCell /> : null}
      {columns.fit.started ? <TableCell /> : null}
      <TableCell className="py-1.5 whitespace-normal">
        {mixed ? <SlideStatus slide={slide} /> : null}
      </TableCell>
      <TableCell className="py-1.5 text-right tabular-nums">
        {foundText(slide.cells, slide.regions)}
      </TableCell>
      {columns.compute && columns.fit.compute ? (
        <TableCell className="py-1.5 text-right font-mono tabular-nums">
          {launch.source === "parfocal" && slide.gpu_seconds > 0
            ? formatCompute(slide.gpu_seconds)
            : ""}
        </TableCell>
      ) : null}
      {columns.cost ? (
        <TableCell className="py-1.5 text-right font-mono tabular-nums">
          {formatDollars(slide.cost_dollars)}
        </TableCell>
      ) : null}
      <TableCell />
    </TableRow>
  );
}

function SlideRows({ launch, columns }: { launch: AiLaunch; columns: RunColumns }) {
  const { t } = useLingui();
  const [shown, setShown] = useState(SHOWN_SLIDES);
  const total = launch.slides.length;
  const more = total - shown;
  const moreText = formatCount(more);
  const mixed = new Set(launch.slides.map((slide) => slide.status)).size > 1;
  const visible = launch.slides.slice(0, shown);
  const hasEnd = more > 0 || launch.tasks.length > 0;
  return (
    <>
      {visible.map((slide, index) => (
        <SlideRow
          key={slide.run_id ?? slide.slide_id}
          launch={launch}
          slide={slide}
          columns={columns}
          mixed={mixed}
          last={!hasEnd && index === visible.length - 1}
        />
      ))}
      {hasEnd ? (
        <TableRow data-testid="ai-run-end" className="border-line-strong bg-surf-section">
          <TableCell />
          <TableCell colSpan={columnCount(columns) - 1} className="pt-1 pb-3 whitespace-normal">
            <span className="flex flex-wrap items-center gap-x-5 gap-y-1 pl-13.5">
              {more > 0 ? (
                <TextLink size="caption" onClick={() => setShown(total)}>
                  {more === 1 ? t`Show 1 more slide` : t`Show ${moreText} more slides`}
                </TextLink>
              ) : null}
              {launch.tasks.length > 0 ? <UsedIn launch={launch} /> : null}
            </span>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function RunCell({
  launch,
  columns,
  onDetails,
}: {
  launch: AiLaunch;
  columns: RunColumns;
  onDetails: () => void;
}) {
  const only = launch.slides.length === 1 ? launch.slides[0] : undefined;
  const lead = leadText(launch);
  const about = originText(launch, columns.sourceAndGpu);
  return (
    <span className="grid gap-0.5">
      <TextLink
        size="caption"
        data-phi
        onClick={onDetails}
        className="text-left text-body-sm font-medium whitespace-normal text-fg wrap-anywhere"
      >
        {titleOf(launch)}
      </TextLink>
      <span className="text-caption text-fg-dim">
        {lead === null ? null : (
          <>
            <span data-phi className="wrap-anywhere">
              {lead}
            </span>
            {" · "}
          </>
        )}
        {only ? (
          <SlideLink launch={launch} slide={only} className="underline underline-offset-2" />
        ) : (
          slidesText(launch.slides.length)
        )}
        {about ? ` · ${about}` : null}
      </span>
      {columns.fit.project ? null : (
        <span className="text-caption text-fg-dim">
          {launch.project_name}
          {columns.fit.started ? null : ` · ${startedText(launch.started_at, now())}`}
        </span>
      )}
      {only && launch.tasks.length > 0 ? (
        <span className="text-caption">
          <UsedIn launch={launch} />
        </span>
      ) : null}
    </span>
  );
}

export function LaunchRows({
  launch,
  columns,
  open,
  selected,
  onToggle,
  onDetails,
}: {
  launch: AiLaunch;
  columns: RunColumns;
  open: boolean;
  selected: boolean;
  onToggle: () => void;
  onDetails: () => void;
}) {
  const { t } = useLingui();
  const total = launch.slides.length;
  const first = launch.slides[0];
  const many = total > 1;
  const expanded = many && open;
  const reason = total === 1 && first?.status === "failed" ? failureText(first) : "";
  return (
    <>
      <TableRow
        data-testid="ai-run-row"
        data-launch={launch.id}
        data-state={selected ? "selected" : undefined}
        className={cn(
          expanded
            ? "bg-surf-section has-aria-expanded:bg-surf-section"
            : "has-aria-expanded:bg-transparent",
        )}
      >
        <TableCell className="w-15">
          {many ? (
            <span className="flex w-11 justify-center">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-expanded={open}
                aria-label={open ? t`Hide ${total} slides` : t`Show ${total} slides`}
                onClick={onToggle}
              >
                <Icon name={open ? "down" : "next"} />
              </Button>
            </span>
          ) : first ? (
            <Thumb slide={first} />
          ) : null}
        </TableCell>
        <TableCell className="min-w-28 whitespace-normal lg:min-w-44">
          <RunCell launch={launch} columns={columns} onDetails={onDetails} />
        </TableCell>
        {columns.fit.project ? (
          <TableCell className="min-w-40 whitespace-normal">
            <Link
              to="/projects/$projectId"
              params={{ projectId: launch.project_id }}
              className="text-fg"
            >
              {launch.project_name}
            </Link>
          </TableCell>
        ) : null}
        {columns.fit.started ? (
          <TableCell>
            <span className="grid gap-0.5">
              <span>{startedText(launch.started_at, now())}</span>
              <span className="text-caption text-fg-dim">
                {launch.on_upload ? t`On upload` : (launch.started_by_name ?? t`Not recorded`)}
              </span>
            </span>
          </TableCell>
        ) : null}
        <TableCell>
          <span className="grid w-fit gap-1.5 lg:min-w-28">
            <span className="flex flex-col items-start gap-2 lg:flex-row lg:items-center">
              <RunStatus launch={launch} />
              <RetryRun launch={launch} />
            </span>
            {isGoing(launch) ? <RunProgress launch={launch} /> : null}
            {reason ? (
              <span className="max-w-40 text-caption whitespace-normal text-warn">{reason}</span>
            ) : null}
          </span>
        </TableCell>
        <TableCell className="text-right">
          <ResultsLink launch={launch} />
        </TableCell>
        {columns.compute && columns.fit.compute ? (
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
          <TableCell className="text-right font-mono tabular-nums">
            {costText(launch) || (launch.source === "imported" ? t`Not run here` : t`Not recorded`)}
          </TableCell>
        ) : null}
        <TableCell>
          <RunActions launch={launch} onDetails={onDetails} />
        </TableCell>
      </TableRow>
      {expanded ? <SlideRows launch={launch} columns={columns} /> : null}
    </>
  );
}
