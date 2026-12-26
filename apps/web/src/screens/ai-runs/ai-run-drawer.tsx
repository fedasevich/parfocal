import { Trans, useLingui } from "@lingui/react/macro";
import {
  type AiLaunch,
  type AiRunSlide,
  cancelModelRun,
  resumeModelRun,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { DrawerPanel } from "@parfocal/ui/components/drawer-panel";
import { Icon } from "@parfocal/ui/components/icon";
import { ObjectIdTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { FoldingZone, Zone, Zones } from "@parfocal/ui/components/zone";
import { cn } from "@parfocal/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { formatClock, formatDayMonth } from "../format.ts";
import { tellFailure } from "../tell-failure.ts";
import { useRunnableProjects } from "../use-runnable-projects.ts";
import { useAiRunActions } from "./ai-run-actions.ts";
import {
  aboutText,
  activityOf,
  canRunAgain,
  computeText,
  costText,
  formatCompute,
  formatCount,
  foundText,
  hasResults,
  isGoing,
  launchFound,
  modelText,
  retryable,
  slideName,
  sourceText,
  titleOf,
} from "./ai-runs-model.ts";
import { RunNameDialog } from "./run-name-dialog.tsx";
import { RunProgress, RunStatus, SlideLink, SlideStatus, Thumb, UsedIn } from "./run-parts.tsx";

const SHOWN_SLIDES = 5;

const dayOf = (iso: string) => formatDayMonth(new Date(iso));
const clockOf = (iso: string) => formatClock(new Date(iso));

function Heading({ launch }: { launch: AiLaunch }) {
  const { t } = useLingui();
  const [renaming, setRenaming] = useState(false);
  const who = launch.on_upload ? t`started on upload` : launch.started_by_name;
  const title = titleOf(launch);
  return (
    <div className="grid gap-1">
      <div className="flex items-start gap-1.5">
        <h2 data-phi className="m-0 text-title-sm font-semibold text-fg wrap-anywhere">
          {title}
        </h2>
        {launch.may_rename ? (
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t`Rename ${title}`}
            title={t`Rename`}
            onClick={() => setRenaming(true)}
          >
            <Icon name="pen" />
          </Button>
        ) : null}
      </div>
      {renaming ? <RunNameDialog launch={launch} onClose={() => setRenaming(false)} /> : null}
      <p className="m-0 text-body-sm text-fg-dim">
        {launch.name === null ? null : (
          <>
            <span data-phi className="wrap-anywhere">
              {modelText(launch)}
            </span>
            {" · "}
          </>
        )}
        {aboutText(launch)}
      </p>
      <p className="m-0 text-body-sm text-fg-dim wrap-anywhere">
        <TextLink
          inline
          render={<Link to="/projects/$projectId" params={{ projectId: launch.project_id }} />}
        >
          {launch.project_name}
        </TextLink>
        {" · "}
        {who ? `${who}, ` : null}
        {dayOf(launch.started_at)} {clockOf(launch.started_at)}
      </p>
    </div>
  );
}

function Figures({ launch, costShown }: { launch: AiLaunch; costShown: boolean }) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const [costOpen, setCostOpen] = useState(costShown);
  const total = launch.slides.length;
  const found = launchFound(launch);
  const [count, unit] = found.split(" ");
  const regionsToo = launch.cells > 0 && launch.regions > 0;
  const cost = costText(launch);
  const items: [string, ReactNode][] = [
    [
      total === 1 ? t`Slide` : t`Slides`,
      launch.done === total || launch.source === "imported"
        ? total
        : t`${launch.done} of ${total} done`,
    ],
  ];
  if (count && unit) {
    const word = unit === "cells" ? t`Cells` : t`Regions`;
    items.push([
      isGoing(launch) ? t`${word} so far` : word,
      hasResults(launch) ? (
        <TextLink key="found" inline render={<a href={actions.viewerHref(launch)} />}>
          {count}
        </TextLink>
      ) : (
        count
      ),
    ]);
  }
  if (regionsToo) items.push([t`Regions`, formatCount(launch.regions)]);
  const computed =
    launch.source === "parfocal" ? launch.gpu_seconds > 0 : launch.source === "lab" && launch.tiles;
  if (computed) items.push([t`Compute`, computeText(launch)]);
  if (cost)
    items.push([
      t`Cost`,
      costOpen ? (
        cost
      ) : (
        <TextLink size="caption" key="cost" onClick={() => setCostOpen(true)}>
          <Trans>Show</Trans>
        </TextLink>
      ),
    ]);
  return (
    <div className="grid flex-none gap-3" data-testid="ai-run-figures">
      <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2">
        {items.map(([label, value]) => (
          <div key={label} className="grid">
            <dt className="text-caption text-fg-dim">{label}</dt>
            <dd className="m-0 text-body font-semibold text-fg tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {isGoing(launch) ? <RunProgress launch={launch} /> : null}
    </div>
  );
}

function SlideActions({ launch, slide }: { launch: AiLaunch; slide: AiRunSlide }) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const [controlling, setControlling] = useState<"resume" | "cancel" | null>(null);
  const name = slideName(slide, launch.slides.length);
  const runnable = useRunnableProjects();
  const control = async (kind: "resume" | "cancel", runId: string) => {
    setControlling(kind);
    try {
      if (kind === "resume") await resumeModelRun(launch.project_id, runId);
      else await cancelModelRun(launch.project_id, runId);
      await actions.refresh();
    } catch (error) {
      tellFailure(error);
    } finally {
      setControlling(null);
    }
  };
  const runId = slide.run_id;
  if (!runnable.has(launch.project_id)) return null;
  return (
    <>
      {slide.actions.includes("retry") ? (
        <Button
          size="xs"
          aria-label={t`Retry ${name}`}
          busy={actions.retrying([slide])}
          onClick={() => void actions.retry(launch.project_id, [slide])}
        >
          <Trans>Retry</Trans>
        </Button>
      ) : null}
      {slide.actions.includes("resume") && runId ? (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t`Resume ${name}`}
          title={t`Resume`}
          busy={controlling === "resume"}
          onClick={() => void control("resume", runId)}
        >
          <Icon name="next" />
        </Button>
      ) : null}
      {slide.actions.includes("cancel") && runId ? (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t`Cancel ${name}`}
          title={t`Cancel`}
          busy={controlling === "cancel"}
          onClick={() => void control("cancel", runId)}
        >
          <Icon name="x-circle" />
        </Button>
      ) : null}
    </>
  );
}

function SlideList({ launch, slides }: { launch: AiLaunch; slides: AiRunSlide[] }) {
  const { t } = useLingui();
  const [shown, setShown] = useState(SHOWN_SLIDES);
  const more = slides.length - shown;
  const moreText = formatCount(more);
  return (
    <div className="grid">
      {slides.slice(0, shown).map((slide) => {
        const finished = slide.status === "done" || slide.status === "imported";
        const found = foundText(slide.cells, slide.regions);
        return (
          <div
            key={slide.run_id ?? slide.slide_id}
            data-testid="ai-run-drawer-slide"
            className="flex items-center gap-2.5 border-b border-line py-1.5 first:pt-0 last:border-b-0 last:pb-0"
          >
            <Thumb slide={slide} />
            <span className="grid min-w-0 flex-1">
              <SlideLink launch={launch} slide={slide} className="truncate font-medium" />
              <span className="text-caption text-fg-dim">
                {finished ? (
                  slide.blinded ? (
                    t`Blinded, no name or image`
                  ) : (
                    slide.folder
                  )
                ) : (
                  <>
                    {slide.folder ? `${slide.folder} · ` : null}
                    <SlideStatus slide={slide} />
                  </>
                )}
              </span>
            </span>
            {found ? <span className="text-fg-dim tabular-nums">{found}</span> : null}
            {launch.source === "parfocal" && slide.gpu_seconds > 0 ? (
              <span className="w-14 text-right font-mono text-fg-dim">
                {formatCompute(slide.gpu_seconds)}
              </span>
            ) : null}
            <SlideActions launch={launch} slide={slide} />
          </div>
        );
      })}
      {more > 0 ? (
        <span className="pt-2.5 pl-13.5">
          <TextLink size="caption" onClick={() => setShown(slides.length)}>
            {more === 1 ? t`Show 1 more slide` : t`Show ${moreText} more slides`}
          </TextLink>
        </span>
      ) : null}
    </div>
  );
}

function Classes({ launch }: { launch: AiLaunch }) {
  const largest = Math.max(1, ...launch.classes.map((item) => item.count));
  return launch.classes.map((item) => (
    <div
      key={item.name}
      className="grid grid-cols-[6rem_minmax(0,1fr)_4rem] items-center gap-2.5 text-body-sm"
    >
      <span className="truncate">{item.name}</span>
      <span
        className="h-1.5 rounded-sm bg-accent"
        style={{ width: `${Math.round((100 * item.count) / largest)}%` }}
      />
      <span className="text-right text-fg-dim tabular-nums">{formatCount(item.count)}</span>
    </div>
  ));
}

function Activity({ launch }: { launch: AiLaunch }) {
  const lines = activityOf(launch);
  const manyDays = new Set(lines.map((line) => dayOf(line.at))).size > 1;
  return (
    <ol className="m-0 grid list-none gap-1.5 p-0 text-body-sm">
      {lines.map((line) => (
        <li
          key={`${line.at}${line.text}`}
          className={cn(
            "grid gap-3",
            manyDays ? "grid-cols-[6.5rem_1fr]" : "grid-cols-[3.5rem_1fr]",
          )}
        >
          <span className="text-fg-dim tabular-nums">
            {manyDays ? `${dayOf(line.at)}, ` : null}
            {clockOf(line.at)}
          </span>
          <span className="wrap-anywhere">{line.text}</span>
        </li>
      ))}
    </ol>
  );
}

function Details({ launch }: { launch: AiLaunch }) {
  const { t } = useLingui();
  const rows: [string, ReactNode][] = [];
  if (launch.source !== "imported")
    rows.push([t`Model`, [launch.model_title, launch.model_version].filter(Boolean).join(" ")]);
  rows.push([t`Source`, sourceText(launch)]);
  if (launch.gpus.length > 0) rows.push([t`GPU`, launch.gpus.join(", ")]);
  if (launch.tiles) rows.push([t`Tiles`, formatCount(launch.tiles)]);
  rows.push([
    t`Run ID`,
    <ObjectIdTag
      key="id"
      copyText={launch.id}
      className="h-auto min-h-5 max-w-full whitespace-normal break-all text-left"
    >
      {launch.id}
    </ObjectIdTag>,
  ]);
  return (
    <dl className="m-0 grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-body-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-fg-dim">{label}</dt>
          <dd className="m-0 min-w-0 wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AiRunDrawer({
  launch,
  costShown,
  onClose,
}: {
  launch: AiLaunch;
  costShown: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const title = titleOf(launch);
  const mayRun = useRunnableProjects().has(launch.project_id);
  const retry = mayRun ? retryable(launch) : [];
  const again = mayRun && canRunAgain(launch);
  const failed = launch.slides.filter((slide) => slide.status === "failed");
  const rest = launch.slides.filter((slide) => slide.status !== "failed");
  const failedCount = failed.length;
  return (
    <DrawerPanel
      label={t`${title} run details`}
      title={title}
      lead={<RunStatus launch={launch} />}
      heading={<Heading launch={launch} />}
      width={540}
      onClose={onClose}
      testId="ai-run-drawer"
      actions={
        <>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t`Open in the viewer`}
            title={t`Open in the viewer`}
            render={<a href={actions.viewerHref(launch)} />}
            nativeButton={false}
          >
            <Icon name="popout" />
          </Button>
          {hasResults(launch) ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t`Download results`}
              title={t`Download results`}
              busy={actions.downloading(launch)}
              onClick={() => void actions.download(launch)}
            >
              <Icon name="download" />
            </Button>
          ) : null}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t`Copy link`}
            title={t`Copy link`}
            busy={actions.copying(launch)}
            onClick={() => void actions.copyLink(launch)}
          >
            <Icon name="link" />
          </Button>
        </>
      }
      footer={
        again || retry.length > 0 ? (
          <span className="flex w-full justify-end gap-2">
            {again ? (
              <Button onClick={() => actions.runAgain(launch)}>
                <Trans>Run again</Trans>
              </Button>
            ) : null}
            {retry.length > 0 ? (
              <Button
                variant="primary"
                busy={actions.retrying(retry)}
                onClick={() => void actions.retry(launch.project_id, retry)}
              >
                {retry.length === 1
                  ? t`Retry the failed slide`
                  : t`Retry ${retry.length} failed slides`}
              </Button>
            ) : null}
          </span>
        ) : undefined
      }
    >
      <Figures launch={launch} costShown={costShown} />
      <Zones className="flex-none">
        {failedCount > 0 ? (
          <Zone
            highlight="warn"
            title={failedCount === 1 ? t`1 slide failed` : t`${failedCount} slides failed`}
          >
            <SlideList launch={launch} slides={failed} />
          </Zone>
        ) : null}
        {rest.length > 0 ? (
          <Zone title={failedCount > 0 ? t`Other slides` : t`Slides`}>
            <SlideList launch={launch} slides={rest} />
          </Zone>
        ) : null}
        {launch.classes.length > 0 || launch.tasks.length > 0 ? (
          <Zone title={t`Results`}>
            <Classes launch={launch} />
            {launch.tasks.length > 0 ? (
              <span className="text-body-sm">
                <UsedIn launch={launch} />
              </span>
            ) : null}
          </Zone>
        ) : null}
        <Zone title={t`Activity`}>
          <Activity launch={launch} />
        </Zone>
        <FoldingZone
          title={t`Details`}
          summary={
            launch.source === "imported" ? t`Source and run ID` : t`Model, source and run ID`
          }
        >
          <Details launch={launch} />
        </FoldingZone>
      </Zones>
    </DrawerPanel>
  );
}
