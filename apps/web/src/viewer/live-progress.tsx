import { useLingui } from "@lingui/react/macro";
import { type ReviewTaskDetail, useGetMe } from "@parfocal/api-client";
import { Icon } from "@parfocal/ui/components/icon";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import { ProgressRing } from "@parfocal/ui/components/progress-meter";
import { ReviewProgressPopover } from "@parfocal/ui/components/review-popovers";
import { ViewedRing } from "@parfocal/ui/components/viewed-ring";
import { useState } from "react";
import { formatDue } from "../screens/format.ts";
import { okData } from "../screens/placeholder.tsx";
import type { CountProgress } from "./count/count-screen.tsx";
import type { LiveReview } from "./live-review.ts";
import {
  type LiveSlideList,
  liveDecisionSplit,
  stepLiveSlide,
  submittedIn,
  timeLeftText,
} from "./live-slides.ts";
import type { SlideLoad } from "./slide-load.ts";

type LiveProgressProps = {
  list: LiveSlideList;
  placeKnown: boolean;
  slideId: string;
  slideLabel: string;
  load: SlideLoad | null;
  task: ReviewTaskDetail | undefined;
  review: LiveReview | undefined;
  counting?: CountProgress | undefined;
  percent: number | null;
  note?: string | undefined;
  objectTotal: number;
  onPeek: () => void;
  onOpenSlide: (slideId: string) => void;
};

export function LiveProgress({
  list,
  placeKnown,
  slideId,
  slideLabel,
  load,
  task,
  review,
  counting,
  percent,
  note,
  objectTotal,
  onPeek,
  onOpenSlide,
}: LiveProgressProps) {
  const [open, setOpen] = useState(false);
  const { t } = useLingui();
  const me = okData(useGetMe().data)?.user_id;
  const position = list.position;
  const timeLeft = timeLeftText(position, list.total);
  const split = task?.kind === "count" ? counting : review?.split;
  const inTask = task !== undefined && load?.task != null && position > 0;
  const showsTimeLeft = review !== undefined || inTask;
  const heading = (
    <span className="grid leading-tight text-left max-[960px]:sr-only">
      <b className={placeKnown ? "font-semibold" : "invisible font-semibold"}>
        {position > 0 ? t`Slide ${position} of ${list.total}` : t`Slide`}
      </b>
      <small
        className={
          placeKnown || !showsTimeLeft
            ? "text-caption text-fg-dim"
            : "invisible text-caption text-fg-dim"
        }
      >
        {showsTimeLeft
          ? timeLeft === null
            ? t`Last slide`
            : t`${timeLeft} left`
          : percent === null
            ? (note ?? t`Opening`)
            : t`${percent}% of the tissue seen`}
      </small>
    </span>
  );
  const ring =
    task?.kind === "review" || task?.kind === "count" || percent === null ? null : (
      <ViewedRing data-testid="viewed-ring" percent={percent} size={34} onClick={onPeek} />
    );
  if (!inTask || task === undefined || load?.task == null) {
    return (
      <>
        {ring}
        {heading}
      </>
    );
  }
  const previous = placeKnown ? stepLiveSlide(list, slideId, -1) : undefined;
  const next = placeKnown ? stepLiveSlide(list, slideId, 1) : undefined;
  return (
    <>
      {ring}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          data-testid="progress-trigger"
          aria-haspopup="dialog"
          title={t`Progress on this slide and in the whole task`}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-ctl border-0 bg-transparent p-1 text-fg outline-none hover:bg-[color-mix(in_srgb,var(--fg)_8%,transparent)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent aria-expanded:bg-[color-mix(in_srgb,var(--fg)_8%,transparent)]"
        >
          {split === undefined ? null : (
            <ProgressRing data-testid="decision-ring" split={split} size={34} />
          )}
          {heading}
          <Icon name="down" className="text-fg-faint" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-4.5">
          <ReviewProgressPopover
            taskCode={load.task.code}
            taskName={load.task.name}
            taskSub={load.project.name}
            slideName={slideLabel}
            slide={split ?? liveDecisionSplit(load.decisions, objectTotal)}
            added={review?.added}
            seenPercent={percent ?? undefined}
            onWholeSlide={() => {
              setOpen(false);
              onPeek();
            }}
            placeKnown={placeKnown}
            position={position}
            slideTotal={list.total}
            submittedCount={submittedIn(list.slides, task.id, me)}
            dueText={task.due_on ? formatDue(task.due_on) : t`No due date`}
            timeLeft={timeLeft ?? t`Last slide`}
            onPrevious={previous === undefined ? undefined : () => onOpenSlide(previous)}
            onNext={next === undefined ? undefined : () => onOpenSlide(next)}
          />
        </PopoverContent>
      </Popover>
    </>
  );
}
