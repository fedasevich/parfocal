import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getDownloadTaskCountTableUrl,
  type ReviewTaskDetail,
  type SlideState,
  useGetReviewTask,
  useGetReviewTaskStates,
  useGetTaskCount,
  useGetTaskCountTable,
  useListProjectSlides,
} from "@parfocal/api-client";
import { Banner, InlineState } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Breadcrumbs } from "@parfocal/ui/components/flow-page";
import { Loader } from "@parfocal/ui/components/loader";
import { PageLead, PageTitle } from "@parfocal/ui/components/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import { StatusTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { destinations } from "../../shell/destinations.ts";
import { usePageTitleDetail } from "../../shell/page-title.ts";
import { useRouterLink } from "../../shell/router-link.tsx";
import { SidebarToggle } from "../../shell/sidebar-toggle.tsx";
import { slideLink } from "../../shell/slide-link.ts";
import { useCanStartTask } from "../../viewer/start-task-with-slide.tsx";
import { startingModeOf } from "../../viewer/viewer-mode.ts";
import { LazyTaskPdf, preloadPdfOverlay } from "../evaluation/pdf-overlay-lazy.tsx";
import { ShareLinks } from "../evaluation/share-links.tsx";
import { andJoin } from "../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { DownloadRegions } from "../measurements/download-regions.tsx";
import { okData } from "../placeholder.tsx";
import { usePeople } from "../project/people.ts";
import { cellsText, everyoneSubmitted, submittedBy, waitingOn } from "./count-numbers.ts";
import { NotCountable, ShareCell } from "./count-share.tsx";
import { ReopenCount } from "./reopen-count.tsx";
import { SlideAgreement } from "./slide-agreement.tsx";

const linked =
  "rounded-sm font-medium text-fg underline decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-solid";

type SlideRowProps = {
  task: ReviewTaskDetail;
  slideId: string;
  label: string;
  state: SlideState | undefined;
  mayReopen: boolean;
};

function SlideName({ task, slideId, label }: SlideRowProps) {
  return (
    <Link
      {...slideLink({
        projectId: task.project_id,
        slideId,
        taskId: task.id,
        mode: startingModeOf(task),
      })}
      className={linked}
      data-phi=""
    >
      {label}
    </Link>
  );
}

function SharedRow(props: SlideRowProps) {
  const { task, slideId, label, state, mayReopen } = props;
  const { t } = useLingui();
  const people = usePeople();
  const count = okData(useGetTaskCount(task.id, slideId).data);
  const tableQuery = useGetTaskCountTable(task.id, slideId);
  const whole = okData(tableQuery.data)?.whole;
  const reason = count?.not_countable ?? null;
  const done = everyoneSubmitted(state);
  return (
    <TableRow data-testid="count-slide">
      <TableCell>
        <SlideName {...props} />
      </TableCell>
      {reason !== null ? (
        <TableCell colSpan={3}>
          <NotCountable reason={reason} />
        </TableCell>
      ) : (
        <>
          <TableCell>
            {tableQuery.isPending ? (
              <Loader label={t`Loading the numbers`} />
            ) : whole === undefined ? (
              <span className="text-fg-dim">
                {count !== undefined && count.status !== "ready" ? (
                  <Trans>The stain is not measured yet</Trans>
                ) : (
                  <Trans>The numbers could not load</Trans>
                )}
              </span>
            ) : (
              <ShareCell
                share={whole.positive_share}
                low={whole.share_low}
                high={whole.share_high}
                cells={whole.positive + whole.negative}
              />
            )}
          </TableCell>
          <TableCell className="text-right tabular-nums">
            {whole ? cellsText(whole.positive + whole.negative) : null}
          </TableCell>
          <TableCell className="text-right tabular-nums">
            {whole ? cellsText(whole.undefined) : null}
          </TableCell>
        </>
      )}
      <TableCell>
        <span className="flex items-center gap-3">
          <StatusTag tone={done ? "ok" : "neutral"}>
            {done
              ? count?.submitted_by
                ? t`Submitted by ${people.byId(count.submitted_by).name}`
                : t`Submitted`
              : t`Not submitted yet`}
          </StatusTag>
          {done && mayReopen ? <ReopenCount taskId={task.id} slideId={slideId} /> : null}
        </span>
      </TableCell>
      <TableCell className="w-px text-right">
        {whole ? (
          <DownloadRegions
            url={getDownloadTaskCountTableUrl(task.id, slideId)}
            iconLabel={t`Download the table of ${label} (CSV)`}
          />
        ) : null}
      </TableCell>
    </TableRow>
  );
}

function OwnRow({
  selected,
  only,
  onSelect,
  ...props
}: SlideRowProps & { selected: boolean; only: boolean; onSelect: () => void }) {
  const { state, label } = props;
  const { t } = useLingui();
  const people = usePeople();
  const names = (ids: string[]) => andJoin(ids.map((id) => people.byId(id).name));
  const waiting = waitingOn(state);
  const submitted = submittedBy(state);
  const done = everyoneSubmitted(state);
  return (
    <TableRow data-testid="count-slide" aria-selected={selected && !only}>
      <TableCell>
        <SlideName {...props} />
      </TableCell>
      <TableCell className="whitespace-normal">
        {submitted.length > 0 ? names(submitted) : <Trans>Nobody yet</Trans>}
      </TableCell>
      <TableCell className="whitespace-normal">
        {waiting.length > 0 ? names(waiting) : <Trans>Nobody</Trans>}
      </TableCell>
      <TableCell className="w-px text-right whitespace-nowrap">
        {done && (selected || only) ? (
          <span className="text-fg-dim">
            <Trans>Numbers below</Trans>
          </span>
        ) : done ? (
          <TextLink
            className="whitespace-nowrap"
            onClick={onSelect}
            aria-label={t`Show the numbers of ${label}`}
          >
            <Trans>Show the numbers</Trans>
          </TextLink>
        ) : (
          <StatusTag>
            <Trans>Numbers hidden</Trans>
          </StatusTag>
        )}
      </TableCell>
    </TableRow>
  );
}

function SharedResults({ rows }: { rows: SlideRowProps[] }) {
  return (
    <TableCard title={<Trans>Slides</Trans>} data-testid="count-results-together">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans>Slide</Trans>
            </TableHead>
            <TableHead>
              <Trans>Positive share</Trans>
            </TableHead>
            <TableHead className="text-right">
              <Trans>Counted cells</Trans>
            </TableHead>
            <TableHead className="text-right">
              <Trans>Undefined cells</Trans>
            </TableHead>
            <TableHead>
              <Trans>Status</Trans>
            </TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <SharedRow key={row.slideId} {...row} />
          ))}
        </TableBody>
      </Table>
    </TableCard>
  );
}

function OwnResults({
  rows,
  slideId,
  onSlide,
}: {
  rows: SlideRowProps[];
  slideId: string | undefined;
  onSlide: (slideId: string) => void;
}) {
  const ready = rows.filter((row) => everyoneSubmitted(row.state));
  const shown = ready.find((row) => row.slideId === slideId) ?? ready[0];
  return (
    <>
      <TableCard
        title={<Trans>Slides</Trans>}
        sub={
          ready.length < rows.length ? (
            <Trans>
              Nobody sees another count, and no numbers show, until everyone on the slide has
              submitted.
            </Trans>
          ) : undefined
        }
        data-testid="count-results-own"
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Trans>Slide</Trans>
              </TableHead>
              <TableHead>
                <Trans>Submitted</Trans>
              </TableHead>
              <TableHead>
                <Trans>Waiting for</Trans>
              </TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <OwnRow
                key={row.slideId}
                {...row}
                only={rows.length === 1}
                selected={shown?.slideId === row.slideId}
                onSelect={() => onSlide(row.slideId)}
              />
            ))}
          </TableBody>
        </Table>
      </TableCard>
      {shown ? (
        <SlideAgreement
          key={shown.slideId}
          taskId={shown.task.id}
          slideId={shown.slideId}
          label={shown.label}
          mayReopen={shown.mayReopen}
        />
      ) : null}
    </>
  );
}

export function CountResultsScreen({
  taskId,
  slideId,
  onSlide,
}: {
  taskId: string;
  slideId: string | undefined;
  onSlide: (slideId: string) => void;
}) {
  const { t } = useLingui();
  const renderLink = useRouterLink();
  const navigate = useNavigate();
  const [reading, setReading] = useState(false);
  const taskQuery = useGetReviewTask(taskId);
  const statesQuery = useGetReviewTaskStates(taskId);
  const task = okData(taskQuery.data);
  const states = okData(statesQuery.data);
  const slides = okData(
    useListProjectSlides(task?.project_id ?? "", { query: { enabled: task !== undefined } }).data,
  );
  const withdrawn = task?.withdrawn_at != null;
  const mayReopen = useCanStartTask(task?.project_id ?? "", false) && !withdrawn;
  usePageTitleDetail(task?.name);
  const rows =
    task?.slides.map((slide) => ({
      task,
      slideId: slide.slide_id,
      label: slides?.find((known) => known.id === slide.slide_id)?.label ?? t`Slide`,
      state: states?.slides.find((state) => state.slide_id === slide.slide_id),
      mayReopen,
    })) ?? [];
  const people = plural(task?.reviewer_count ?? 0, { one: "# person", other: "# people" });
  const alone = task?.reviewer_count === 1;
  const inside = task?.only_inside ?? [];
  return (
    <main
      className="flex h-full min-h-110 flex-col gap-(--density-flow-gap) overflow-auto px-7 pt-4 pb-5 max-md:px-3.5"
      data-testid="count-results"
    >
      <header className="grid gap-2">
        <Breadcrumbs
          start={<SidebarToggle />}
          renderLink={renderLink}
          items={[
            {
              label: t`Review tasks`,
              href: `${destinations.project(task?.project_id ?? "")}?tab=tasks`,
            },
            { label: task?.code ?? "" },
            { label: t`Results` },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <PageTitle>{task?.name ?? t`Results`}</PageTitle>
          {task?.kind === "count" && !withdrawn ? (
            <span className="ml-auto flex flex-wrap gap-2">
              <Button
                variant="secondary"
                data-testid="count-pdf"
                onPointerEnter={preloadPdfOverlay}
                onFocus={preloadPdfOverlay}
                onClick={() => setReading(true)}
              >
                <Trans>PDF report</Trans>
              </Button>
              <Button
                variant="secondary"
                data-testid="count-dataset"
                onClick={() => void navigate({ to: "/tasks/$taskId/dataset", params: { taskId } })}
              >
                <Trans>Training dataset</Trans>
              </Button>
              {mayReopen ? (
                <ShareLinks taskId={taskId} taskCode={task.code} version={null} />
              ) : null}
            </span>
          ) : null}
        </div>
        {task ? (
          <PageLead>
            {alone
              ? t`One person counts each slide.`
              : task.count?.way === "own"
                ? t`${people} each make their own count.`
                : t`${people} share one count on each slide.`}{" "}
            {inside.length > 0 ? t`Only cells inside ${andJoin(inside)} are counted.` : null}
          </PageLead>
        ) : null}
      </header>
      {withdrawn ? (
        <Banner inline tone="warn" data-testid="count-withdrawn">
          <Trans>This task was withdrawn, so nobody can count in it any more.</Trans>
        </Banner>
      ) : null}
      {failedToLoad(taskQuery) || failedToLoad(statesQuery) ? (
        <LoadFailed
          title={<Trans>The results could not load</Trans>}
          queries={[taskQuery, statesQuery]}
        />
      ) : task === undefined || states === undefined ? (
        <Loader label={t`Opening the results`} size="page" />
      ) : task.kind !== "count" ? (
        <InlineState title={<Trans>This is not a counting task</Trans>}>
          <Trans>Only counting tasks have a results page.</Trans>
        </InlineState>
      ) : task.count?.way === "own" ? (
        <OwnResults rows={rows} slideId={slideId} onSlide={onSlide} />
      ) : (
        <SharedResults rows={rows} />
      )}
      {reading ? <LazyTaskPdf taskId={taskId} onClose={() => setReading(false)} /> : null}
    </main>
  );
}
