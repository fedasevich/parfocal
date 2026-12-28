import { useLingui } from "@lingui/react/macro";
import {
  getGetSlideAiProgressQueryOptions,
  useGetFolder,
  useListProjectResultSets,
  useListProjectSlides,
  useListProjects,
} from "@parfocal/api-client";
import type { MoreItem, SlideRowData } from "@parfocal/ui/components/review-popovers";
import {
  PinnedSlideStrip,
  ReviewProgressPopover,
  SlidesPopover,
} from "@parfocal/ui/components/review-popovers";
import type { ReviewMode } from "@parfocal/ui/components/review-top-bar";
import { useQueries } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useEverySlide } from "../../every-slide.ts";
import { useBindings } from "../../keys/personal-keys.ts";
import { useHotkeys } from "../../keys/use-hotkeys.ts";
import { submittedStates } from "../../presence/blinded.ts";
import { destinations } from "../../shell/destinations.ts";
import { usePinnedStrip } from "../../shell/pinned-strip.ts";
import { useGoTo } from "../../shell/router-link.tsx";
import { formatDue } from "../format.ts";
import { okData } from "../placeholder.tsx";
import { slideThumbUrl } from "../slide-thumb-url.ts";
import { useRunnableProjects } from "../use-runnable-projects.ts";
import type { ReviewSession } from "./review-data.ts";
import type { SlideCounts } from "./review-top.tsx";
import { timeLeft } from "./review-top.tsx";
import { slideExportItems } from "./slide-export-items.ts";
import { recallSlideCamera, stepSlideId } from "./slide-switch.ts";
import { slidePickerSummary, topBarMoreItems } from "./top-bar-model.ts";

const slideStepKeys = ["prevslide", "nextslide"];
const processingStates = new Set(["uploaded", "ai-running"]);

const seenPercentInPrototype = 38;

export type ReviewTopPopovers = {
  slidesPopover: ReactNode;
  slideSummary: string;
  pinnedStrip: ReactNode;
  progressPopover: ReactNode;
  moreItems: MoreItem[] | undefined;
};

type Options = {
  mode: ReviewMode;
  session: ReviewSession;
  counts: SlideCounts | undefined;
  onWholeSlide?: (() => void) | undefined;
};

export function useReviewTopPopovers({
  mode,
  session,
  counts,
  onWholeSlide,
}: Options): ReviewTopPopovers {
  const { t } = useLingui();
  const goTo = useGoTo();
  const task = session.task;
  const projectId = task?.project_id ?? "";
  const enabled = projectId !== "";
  const mayRun = useRunnableProjects().has(projectId);
  const project = okData(useListProjects().data)?.find((item) => item.id === projectId);
  const resultSets = okData(useListProjectResultSets(projectId, { query: { enabled } }).data);
  const mySlides = useEverySlide({ project_id: projectId }, { enabled }).slides ?? [];
  const projectSlides = okData(useListProjectSlides(projectId, { query: { enabled } }).data) ?? [];
  const placedById = new Map(projectSlides.map((slide) => [slide.id, slide]));
  const folderId = placedById.get(session.slideId)?.folder?.id ?? "";
  const folderDetail = okData(
    useGetFolder(projectId, folderId, { query: { enabled: enabled && folderId !== "" } }).data,
  );

  const inTask = new Set((task?.slides ?? []).map((slide) => slide.slide_id));
  const setsOf = (slideId: string) =>
    (resultSets ?? []).filter((set) => set.slide_id === slideId).length;
  const pick = (slideId: string) => {
    if (!projectId) return;
    const target = new URL(
      destinations.slide(
        projectId,
        slideId,
        task?.id,
        undefined,
        recallSlideCamera(session.meId, slideId),
      ),
      window.location.origin,
    );
    target.searchParams.set("scene", "objects");
    void goTo(`${target.pathname}${target.search}`);
  };
  const rowOf = (slideId: string) => mySlides.find((slide) => slide.id === slideId);
  const isProcessing = (slideId: string) => processingStates.has(rowOf(slideId)?.status ?? "");

  const processingIds = [
    ...(folderDetail?.slides ?? []).map((slide) => slide.id),
    ...inTask,
  ].filter((slideId, index, all) => isProcessing(slideId) && all.indexOf(slideId) === index);
  const processingPercents = useQueries({
    queries: processingIds.map((slideId) => getGetSlideAiProgressQueryOptions(slideId)),
  });
  const processingOf = (slideId: string) => {
    const at = processingIds.indexOf(slideId);
    const progress = okData(processingPercents[at]?.data);
    if (progress === undefined) return { percent: 0, label: "Waiting for the AI" };
    const percent =
      progress.state === "ready"
        ? 100
        : Math.round(
            progress.steps.reduce((sum, step) => sum + step.percent, 0) /
              Math.max(1, progress.steps.length),
          );
    return { percent, label: "The AI is reading" };
  };

  const statusOf = (slideId: string, current: boolean, queued: boolean): SlideRowData["status"] => {
    if (current) return { label: "In review", tone: "accent" };
    if (isProcessing(slideId)) return { label: "Processing", tone: "neutral" };
    const state = rowOf(slideId)?.reviews.find((review) => review.task_id === task?.id)?.state;
    if (state !== undefined && submittedStates.has(state))
      return { label: "Submitted", tone: "ok" };
    return queued
      ? { label: "To review", tone: "neutral" }
      : { label: "Not in task", tone: "neutral" };
  };
  const progressOf = (slideId: string) =>
    isProcessing(slideId) ? { progress: processingOf(slideId) } : {};
  const decidedText = counts ? `${counts.decided} of ${counts.total} decided` : undefined;

  const grouped = folderId !== "";
  const folderSlides: SlideRowData[] = grouped
    ? (folderDetail?.slides ?? []).map((slide) => {
        const current = slide.id === session.slideId;
        const queued = inTask.has(slide.id);
        const sub = current
          ? decidedText
          : queued || isProcessing(slide.id)
            ? undefined
            : t`Not part of this task`;
        return {
          id: slide.id,
          name: `${slide.label} · ${slide.stain}`,
          thumb: slideThumbUrl(slide.id),
          resultSets: setsOf(slide.id),
          current,
          status: statusOf(slide.id, current, queued),
          ...(sub ? { sub } : {}),
          ...progressOf(slide.id),
        };
      })
    : [...inTask].map((slideId) => {
        const current = slideId === session.slideId;
        const row = rowOf(slideId);
        const placed = placedById.get(slideId);
        const name = current
          ? session.slideName || (row?.label ?? slideId)
          : placed
            ? `${placed.label} · ${placed.stain}`
            : (row?.label ?? slideId);
        const sub = current ? decidedText : undefined;
        return {
          id: slideId,
          name,
          thumb: slideThumbUrl(slideId),
          resultSets: setsOf(slideId),
          current,
          status: statusOf(slideId, current, true),
          ...(sub ? { sub } : {}),
          ...progressOf(slideId),
        };
      });
  if (folderSlides.length === 0 && session.slideName) {
    folderSlides.push({
      id: session.slideId,
      name: session.slideName,
      thumb: slideThumbUrl(session.slideId),
      resultSets: setsOf(session.slideId),
      current: true,
      status: { label: t`In review`, tone: "accent" },
      ...(decidedText ? { sub: decidedText } : {}),
    });
  }
  const inFolder = new Set(folderSlides.map((slide) => slide.id));
  const outsideSlides: SlideRowData[] = grouped
    ? [...inTask]
        .filter((slideId) => !inFolder.has(slideId))
        .map((slideId) => {
          const row = rowOf(slideId);
          const otherFolder = placedById.get(slideId)?.folder?.name;
          return {
            id: slideId,
            name: row?.label ?? slideId,
            thumb: slideThumbUrl(slideId),
            resultSets: setsOf(slideId),
            status: statusOf(slideId, false, true),
            sub: otherFolder ? t`Folder ${otherFolder}` : t`Outside any folder`,
            ...progressOf(slideId),
          };
        })
    : [];

  const stepBindings = useBindings(["viewer"], slideStepKeys);
  const stepIds =
    (folderDetail?.slides.length ?? 0) > 0
      ? [...folderSlides, ...outsideSlides].map((slide) => slide.id)
      : [...inTask];
  useHotkeys(stepBindings, ({ action }) => {
    if (mode === "guided") return;
    const target = stepSlideId(stepIds, session.slideId, action === "nextslide" ? 1 : -1);
    if (target !== undefined) pick(target);
  });

  const folderName = folderDetail?.name ?? session.folderName;
  const folderTitle =
    grouped && folderName ? t`Folder ${folderName}` : project ? t`Outside any folder` : undefined;
  const compareStub = t`Opens the compare view with the right side picker open`;
  const compareTo = () => {
    if (!projectId) return undefined;
    return () => void goTo(destinations.compareSlides(projectId, session.slideId, task?.id));
  };
  const openSideBySide = (otherSlideId: string) => {
    if (!projectId) return undefined;
    return () =>
      void goTo(destinations.compareSlides(projectId, session.slideId, task?.id, otherSlideId));
  };
  const slidesPopover = (
    <SlidesPopover
      folderTitle={folderTitle}
      folderSub={project?.name}
      onOpenFolder={projectId ? () => void goTo(destinations.project(projectId)) : undefined}
      openFolderLabel={grouped ? t`Open the folder` : t`Open the project`}
      folderHeading={grouped ? t`Slides in this folder` : t`Slides in this task`}
      folderSlides={folderSlides}
      outsideHeading={task ? t`Slides outside this folder in task ${task.code}` : undefined}
      outsideSlides={outsideSlides}
      onPick={pick}
      onSideBySide={projectId ? (id) => openSideBySide(id)?.() : undefined}
      sideBySideTitle={compareStub}
      footer={{
        resultSetsLabel: t`Result sets of ${session.slideName.split(" ")[0] ?? ""}`,
        onResultSets: projectId
          ? () => void goTo(destinations.slide(projectId, session.slideId, task?.id))
          : undefined,
        onCompare: compareTo(),
        compareTitle: compareStub,
        onAddSlides: projectId ? () => void goTo(destinations.upload(projectId)) : undefined,
        addSlidesTitle: grouped ? t`Add slides to this folder` : t`Add slides to this project`,
      }}
    />
  );

  const [stripPinned] = usePinnedStrip();
  const stripSlides = [...folderSlides, ...outsideSlides];
  const pinnedStrip =
    stripPinned && mode !== "guided" && stripSlides.length > 1 ? (
      <PinnedSlideStrip slides={stripSlides} onPick={pick} />
    ) : null;

  const neighbours = session.neighbours;
  const progressPopover =
    task && neighbours && counts ? (
      <ReviewProgressPopover
        taskCode={task.code}
        taskName={task.name}
        taskSub={project?.name ?? ""}
        slideName={session.slideName}
        slide={counts}
        seenPercent={seenPercentInPrototype}
        onWholeSlide={onWholeSlide}
        wholeSlideTitle={onWholeSlide ? undefined : "Shows the whole slide in the next update"}
        position={neighbours.position}
        slideTotal={neighbours.total}
        submittedCount={neighbours.position - 1}
        dueText={task.due_on ? formatDue(task.due_on) : "No due date"}
        timeLeft={timeLeft(session).replace(/ left$/, "")}
        guided={mode === "guided"}
        onPrevious={
          neighbours.previous
            ? () =>
                void goTo(
                  mode === "guided"
                    ? destinations.guided(task.id, neighbours.previous?.id)
                    : destinations.slide(projectId, neighbours.previous?.id ?? "", task.id),
                )
            : undefined
        }
        onNext={
          neighbours.next
            ? () => void goTo(destinations.slide(projectId, neighbours.next?.id ?? "", task.id))
            : undefined
        }
      />
    ) : undefined;

  const moreItems: MoreItem[] | undefined =
    mode === "adjudicate"
      ? undefined
      : [
          ...topBarMoreItems({
            mayRun,
            mode,
            projectId,
            slideId: session.slideId,
            taskId: task?.id,
            go: (href) => void goTo(href),
          }),
          ...slideExportItems(session.slideId, task?.id),
        ];

  const slideSummary = slidePickerSummary({
    folderName: session.folderName,
    position: session.neighbours?.position,
    total: session.neighbours?.total,
    resultSets: setsOf(session.slideId),
  });

  return { slidesPopover, slideSummary, pinnedStrip, progressPopover, moreItems };
}
