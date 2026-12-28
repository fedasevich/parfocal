import { Trans, useLingui } from "@lingui/react/macro";
import {
  type ReviewTaskDetail,
  useGetMe,
  useGetSlideNeighbours,
  useListProjectSlides,
} from "@parfocal/api-client";
import { reducedMotionQuery } from "@parfocal/tokens";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import { PinnedSlideStrip } from "@parfocal/ui/components/review-popovers";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useEverySlide } from "../every-slide.ts";
import { ViewingNow } from "../presence/viewing-now.tsx";
import { formatDue } from "../screens/format.ts";
import { okData } from "../screens/placeholder.tsx";
import { useReviewSession } from "../screens/review/review-data.ts";
import { useNarrowScreen } from "../screens/review/use-narrow-screen.ts";
import { slideThumbUrl } from "../screens/slide-thumb-url.ts";
import { AccountMenu } from "../shell/account-menu.tsx";
import { personOf } from "../shell/global-shell.tsx";
import { usePinnedStrip } from "../shell/pinned-strip.ts";
import { LiveProgress } from "./live-progress.tsx";
import { type LiveReview, liveReview } from "./live-review.ts";
import {
  type LiveSlideList,
  type LiveSlideRow,
  type LiveSlideScope,
  liveSlideList,
  stepLiveSlide,
  withNeighbours,
} from "./live-slides.ts";
import { LiveSlidesPopover } from "./live-slides-popover.tsx";
import { resultSetOnScreen } from "./result-set-state.ts";
import type { ReturnKind } from "./return-page.ts";
import { SavePictureButton } from "./save-picture.tsx";
import { SlideExportMenu } from "./slide-export-menu.tsx";
import type { SlideLoad } from "./slide-load.ts";
import { useSlidePlace } from "./slide-steps.ts";
import { StartTaskWithSlide } from "./start-task-with-slide.tsx";
import { useReturnPage } from "./use-return-page.ts";
import type { ModeChoice } from "./viewer-mode.ts";

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function facts(
  load: SlideLoad,
  task: ReviewTaskDetail | undefined,
  folderFact: string | null,
): string[] {
  if (load.task) {
    return [load.project.name, ...(task?.due_on ? [`due ${formatDue(task.due_on)}`] : [])];
  }
  return [...(folderFact ? [folderFact] : []), plural(load.resultSets.length, "result set")];
}

function GuidedSlideChip({
  slideId,
  label,
  position,
  total,
}: {
  slideId: string;
  label: string;
  position: number | undefined;
  total: number | undefined;
}) {
  const { t } = useLingui();
  return (
    <span
      data-testid="guided-slide-chip"
      title={
        position === undefined || total === undefined
          ? t`Submit opens the next slide`
          : t`Slide ${position} of ${total}. Submit opens the next one`
      }
      className="inline-flex h-10 shrink-0 items-center gap-2.5 rounded-ctl border border-line bg-transparent pr-3 pl-1.5 text-fg"
    >
      <span
        aria-hidden="true"
        data-slot="slide-thumb"
        className="h-6.5 w-9 shrink-0 rounded-[4px] bg-[#f1eef2] bg-cover bg-center"
        style={{ backgroundImage: `url(${slideThumbUrl(slideId)})` }}
      />
      <b className="max-w-56 truncate text-body-sm font-semibold" data-phi="">
        {label}
      </b>
    </span>
  );
}

function SlidePicker({
  list,
  slideId,
  label,
  children,
}: {
  list: LiveSlideList;
  slideId: string;
  label: string;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const scopeTitles: Record<LiveSlideScope, string> = {
    task: t`Slides in this task`,
    folder: t`Slides in this folder`,
    project: t`Slides in this project`,
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-testid="slide-picker"
        aria-haspopup="dialog"
        title={scopeTitles[list.scope]}
        className="inline-flex h-8 min-w-38 shrink cursor-pointer max-md:min-w-0 items-center gap-2.5 rounded-ctl border border-line-strong bg-btn-bg pr-2.5 pl-1.5 text-fg outline-none hover:border-fg-faint focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent aria-expanded:border-fg-faint"
      >
        <span
          aria-hidden="true"
          data-slot="slide-thumb"
          className="h-5.5 w-7.5 shrink-0 rounded-[4px] bg-[#f1eef2] bg-cover bg-center"
          style={{ backgroundImage: `url(${slideThumbUrl(slideId)})` }}
        />
        <b className="min-w-0 max-w-56 truncate text-body-sm font-semibold" data-phi="">
          {label}
        </b>
        <Icon name="down" className="text-fg-faint" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto p-0"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("button")) setOpen(false);
        }}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

type LiveTopBarProps = {
  projectId: string;
  slideId: string;
  load: SlideLoad | null;
  scopeKnown: boolean;
  task: ReviewTaskDetail | undefined;
  choice: ModeChoice;
  choices: readonly ModeChoice[];
  guided?: boolean;
  onMode: (next: ModeChoice) => void;
  onOpenSlide: (slideId: string) => void;
  onSubmit: (() => void) | undefined;
  submitState?:
    | { sending: boolean; failed: boolean; submitted: boolean; dialogOpen?: boolean }
    | undefined;
  onResultSets?: (() => void) | undefined;
  onCompare?: (() => void) | undefined;
  percent: number | null;
  progressNote?: string | undefined;
  objectTotal: number;
  onPeek: () => void;
  statusRef: (node: HTMLElement | null) => void;
  finishRef?: ((node: HTMLElement | null) => void) | undefined;
  storage: ReactNode;
  resultSetId?: string | undefined;
  shownSetIds?: readonly string[] | undefined;
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.getAttribute("data-motion") === "reduced") return true;
  if (document.querySelector('[data-motion="reduced"]') !== null) return true;
  return window.matchMedia?.(reducedMotionQuery).matches ?? false;
}

type PlacedTopBarProps = LiveTopBarProps & {
  list: LiveSlideList;
  placeKnown: boolean;
  projectSlides: readonly LiveSlideRow[];
  position: number | undefined;
  total: number | undefined;
};

function ReviewTopBar({ taskId, ...props }: PlacedTopBarProps & { taskId: string }) {
  const session = useReviewSession(taskId, props.slideId);
  const review = liveReview(session);
  return <TopBar {...props} review={review} opinionReady={session.opinion !== undefined} />;
}

const awaited = (query: { isPending: boolean; fetchStatus: string }) =>
  query.isPending && query.fetchStatus !== "paused";

export function LiveTopBar(props: LiveTopBarProps) {
  const { projectId, slideId, task, load, scopeKnown } = props;
  const listedSlides = useEverySlide({ project_id: projectId });
  const mySlides = listedSlides.slides ?? [];
  const placed = okData(useListProjectSlides(projectId).data) ?? [];
  const folderBySlide = new Map(placed.map((slide) => [slide.id, slide.folder]));
  const projectSlides: LiveSlideRow[] = mySlides.map((slide) => ({
    ...slide,
    folder: folderBySlide.get(slide.id) ?? null,
  }));
  const neighboursQuery = useGetSlideNeighbours(
    slideId,
    task === undefined
      ? { from: "all-slides", project_id: projectId }
      : { from: "task", task_id: task.id },
    { query: { enabled: scopeKnown } },
  );
  const neighbours = okData(neighboursQuery.data);
  const listed = liveSlideList({
    slideId,
    slides: projectSlides,
    taskSlideIds: task?.slides.map((slide) => slide.slide_id),
    folderSlideIds: load?.folder?.slideIds,
  });
  const list = task?.kind === "count" ? listed : withNeighbours(listed, neighbours);
  const ownOrderKnown = list.scope === "task" || (!awaited(listedSlides) && !listedSlides.more);
  const placeKnown =
    scopeKnown &&
    (list.scope === "folder"
      ? ownOrderKnown
      : neighbours !== undefined || (ownOrderKnown && !awaited(neighboursQuery)));
  useSlidePlace(
    slideId,
    placeKnown,
    stepLiveSlide(list, slideId, -1),
    stepLiveSlide(list, slideId, 1),
  );
  const place = {
    list,
    placeKnown,
    projectSlides,
    position: neighbours?.position,
    total: neighbours?.total,
  };
  return task?.kind === "review" ? (
    <ReviewTopBar {...props} {...place} taskId={task.id} />
  ) : (
    <TopBar {...props} {...place} review={undefined} opinionReady={false} />
  );
}

function TopBar({
  projectId,
  slideId,
  load,
  task,
  choice,
  choices,
  guided = false,
  onMode,
  onOpenSlide,
  onSubmit,
  submitState,
  onResultSets,
  onCompare,
  percent,
  progressNote,
  objectTotal,
  onPeek,
  statusRef,
  finishRef,
  storage,
  resultSetId,
  shownSetIds,
  list,
  placeKnown,
  projectSlides,
  position,
  total,
  review,
  opinionReady,
}: PlacedTopBarProps & { review: LiveReview | undefined; opinionReady: boolean }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const choiceLabels: Record<ModeChoice, string> = {
    look: t`Look`,
    review: t`Review`,
    guided: t`Guided`,
    annotate: t`Annotate`,
    count: t`Count`,
  };
  const submitReasonId = useId();
  const me = okData(useGetMe().data);
  const reviewTask = task?.kind === "review";
  const showsExport =
    task === undefined ? choice === "annotate" : !reviewTask || choice === "annotate";
  const title = load?.task?.name ?? load?.project.name ?? "";
  const slideLabel = review?.slideName || (load?.slide?.label ?? t`Slide`);
  const back = useReturnPage();
  const backLabels: Record<ReturnKind, string> = {
    "my-work": t`My work`,
    project: t`Project`,
    disagreements: t`Disagreements`,
    adjudication: t`Adjudication`,
    evaluation: t`Evaluation`,
    "sign-off": t`Sign-off`,
    "task-comments": t`Comments`,
    search: t`Search`,
    notifications: t`Notifications`,
    home: t`Home`,
  };
  const backLabel = backLabels[back.kind];
  const openCount = review?.split.open;
  const [halo, setHalo] = useState(false);
  const seenOpen = useRef<{ slideId: string; open: number | undefined; played: boolean }>({
    slideId,
    open: undefined,
    played: false,
  });
  useEffect(() => {
    const previous = seenOpen.current;
    if (previous.slideId !== slideId) {
      seenOpen.current = { slideId, open: openCount, played: false };
      setHalo(false);
      return;
    }
    if (openCount === undefined) return;
    const droppedToZero =
      previous.open !== undefined &&
      previous.open > 0 &&
      openCount === 0 &&
      !submitState?.submitted;
    const alreadyPlayed = previous.played;
    seenOpen.current = { slideId, open: openCount, played: alreadyPlayed || droppedToZero };
    if (droppedToZero && !alreadyPlayed && !prefersReducedMotion()) {
      setHalo(true);
    }
  }, [slideId, openCount, submitState?.submitted]);
  const narrow = useNarrowScreen();
  const [moreOpen, setMoreOpen] = useState(false);
  const directSending = submitState?.sending === true && submitState.dialogOpen !== true;
  const directFailed =
    submitState?.failed === true && submitState.dialogOpen !== true && !directSending;
  const [stripPinned] = usePinnedStrip();
  const strip =
    stripPinned && !guided && list.slides.length > 1 ? (
      <PinnedSlideStrip
        slides={list.slides.map((slide) => ({
          id: slide.id,
          name: slide.label,
          thumb: slideThumbUrl(slide.id),
          resultSets: 0,
          status: { label: slide.label, tone: "neutral" },
          current: slide.id === slideId,
        }))}
        onPick={onOpenSlide}
      />
    ) : null;
  const tools = (
    <>
      {showsExport ? (
        <SlideExportMenu slideId={slideId} taskId={task?.id} slideOnly={reviewTask} />
      ) : guided ? null : (
        <SavePictureButton slideId={slideId} />
      )}
      {choices.length < 2 ? null : (
        <SegmentedControl
          aria-label={t`Mode`}
          data-testid="mode-switch"
          data-tour="mode-switch"
          className="shrink-0"
          {...(guided ? { size: "lg" as const } : {})}
          value={choice}
          onValueChange={(next: string) => {
            const picked = choices.find((value) => value === next);
            if (picked === undefined) return;
            setMoreOpen(false);
            onMode(picked);
          }}
          options={choices.map((value) => ({ value, label: choiceLabels[value] }))}
        />
      )}
      <StartTaskWithSlide
        projectId={projectId}
        slideId={slideId}
        resultSetId={resultSetOnScreen(load?.resultSets ?? [], resultSetId, shownSetIds)}
        inTask={task !== undefined}
        iconWhenNarrow={!narrow}
      />
    </>
  );
  return (
    <>
      <header
        data-testid="live-top-bar"
        data-guided={guided || undefined}
        className={`flex shrink-0 items-center gap-3 border-line border-b bg-chrome px-3 text-body-sm max-md:h-auto max-md:gap-1.5 max-md:px-2 max-md:py-1.5 ${guided ? "h-16" : "h-11"}`}
      >
        <a
          href={back.href}
          data-testid="viewer-back"
          data-return={back.kind}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
            event.preventDefault();
            void navigate({ href: back.href });
          }}
          title={t`Back to ${backLabel}. Every answer is saved`}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-ctl px-2 font-medium ${guided ? "h-10" : "h-8"} text-fg-dim no-underline hover:text-fg`}
        >
          <Icon name="back" />
          <span className="max-md:sr-only">{backLabel}</span>
        </a>
        <span aria-hidden="true" className="h-6 w-px shrink-0 bg-line max-md:hidden" />
        <div
          data-testid="slide-header"
          data-phi=""
          className="flex min-w-0 items-center gap-3 max-md:flex-1"
        >
          <div className="grid min-w-0 leading-tight max-md:hidden">
            <b
              className="truncate font-semibold"
              title={load?.task ? `${load.task.code} · ${load.task.name}` : undefined}
            >
              {title}
            </b>
            <small className="truncate text-caption text-fg-dim">
              {load
                ? facts(load, task, load.folder ? t`Folder ${load.folder.name}` : null).join(" · ")
                : ""}
            </small>
          </div>
          {guided ? (
            <GuidedSlideChip
              slideId={slideId}
              label={slideLabel}
              position={position}
              total={total}
            />
          ) : (
            <SlidePicker list={list} slideId={slideId} label={slideLabel}>
              <LiveSlidesPopover
                projectId={projectId}
                slideId={slideId}
                slideLabel={load?.slide?.label ?? slideLabel}
                list={list}
                slides={projectSlides}
                load={load}
                task={task}
                onPick={onOpenSlide}
                onResultSets={onResultSets}
                onCompare={onCompare}
              />
            </SlidePicker>
          )}
        </div>
        <span
          data-testid="slide-progress"
          className="inline-flex shrink-0 items-center gap-2.5"
          title={t`Progress on this slide and in the list`}
        >
          <LiveProgress
            list={list}
            placeKnown={placeKnown}
            slideId={slideId}
            slideLabel={slideLabel}
            load={load}
            task={task}
            review={review}
            percent={percent}
            note={progressNote}
            objectTotal={objectTotal}
            onPeek={onPeek}
            onOpenSlide={onOpenSlide}
          />
        </span>
        {storage}
        <span className="flex-1 max-md:hidden" />
        <span ref={statusRef} data-slot="live-save-status" className="min-w-0" />
        {narrow ? (
          <Popover open={moreOpen} onOpenChange={setMoreOpen}>
            <PopoverTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t`More for this slide`}
                  title={t`More for this slide`}
                />
              }
            >
              <Icon name="more" />
            </PopoverTrigger>
            <PopoverContent align="end" className="grid w-auto justify-items-start gap-2 p-3">
              {tools}
            </PopoverContent>
          </Popover>
        ) : (
          tools
        )}
        {onSubmit && reviewTask && directFailed ? (
          <InlineError data-testid="top-submit-failed" className="shrink-0">
            <Trans>The slide was not submitted. Nothing was lost.</Trans>
          </InlineError>
        ) : null}
        {onSubmit && reviewTask && review?.submitReason !== undefined ? (
          <span
            id={submitReasonId}
            data-testid="top-submit-reason"
            className="hidden shrink-0 whitespace-nowrap text-caption text-fg-dim min-[1440px]:inline"
          >
            {review.submitReason}
          </span>
        ) : null}
        {onSubmit && reviewTask ? (
          <Button
            variant="primary"
            aria-describedby={review?.submitReason === undefined ? undefined : submitReasonId}
            data-testid="top-submit"
            data-submitted={submitState?.submitted === true}
            className={halo ? "pf-submit-halo" : undefined}
            onAnimationEnd={() => setHalo(false)}
            {...(guided ? { size: "lg" as const } : {})}
            disabled={
              review === undefined ||
              !opinionReady ||
              review.submitReason !== undefined ||
              submitState?.submitted
            }
            busy={directSending}
            title={
              review === undefined || !opinionReady
                ? t`Opening the objects of this slide`
                : (review.submitReason ?? t`Send your decisions and answers on this slide`)
            }
            onClick={onSubmit}
          >
            {directSending ? (
              <Trans>Submitting</Trans>
            ) : directFailed && !submitState?.submitted ? (
              <Trans>Try again</Trans>
            ) : (
              <Trans>Submit</Trans>
            )}
          </Button>
        ) : null}
        {task !== undefined && !reviewTask && finishRef !== undefined ? (
          <span ref={finishRef} data-slot="top-finish" className="flex shrink-0 empty:hidden" />
        ) : null}
        <ViewingNow slideId={slideId} taskId={task?.id} />
        <AccountMenu me={me} person={personOf(me)} home />
      </header>
      {strip}
    </>
  );
}
