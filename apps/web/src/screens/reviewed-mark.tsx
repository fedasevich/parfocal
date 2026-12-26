import { useLingui } from "@lingui/react/macro";
import type { FinishedReview } from "@parfocal/api-client";
import { Icon } from "@parfocal/ui/components/icon";
import { PersonAvatar } from "@parfocal/ui/components/person";
import { Tooltip, TooltipContent, TooltipTrigger } from "@parfocal/ui/components/tooltip";
import { cn } from "@parfocal/ui/lib/utils";
import { formatDayMonth } from "./format.ts";
import { usePeople } from "./people.ts";
import { SlideThumb } from "./slide-thumb.tsx";

const decisions = ["agree", "disagree", "unsure"] as const;
const colours = {
  agree: "bg-decision-agree",
  disagree: "bg-decision-disagree",
  unsure: "bg-decision-unsure",
};

const tasksOf = (reviews: readonly FinishedReview[]) => [
  ...Map.groupBy(reviews, (review) => review.task_code),
];

function Review({ review }: { review: FinishedReview }) {
  const { t } = useLingui();
  const person = usePeople()(review.user_id);
  const names = { agree: t`Agree`, disagree: t`Disagree`, unsure: t`Not sure` };
  const counts = review.decisions;
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
      <PersonAvatar person={person} size={24} />
      <span className="truncate text-body-sm font-medium">{person?.name ?? t`A reviewer`}</span>
      <span className="text-fg-dim">{formatDayMonth(new Date(review.submitted_at))}</span>
      {counts ? (
        <span className="col-start-2 col-end-4 flex gap-3 text-fg-dim">
          {decisions.map((decision) => (
            <span key={decision} className="flex items-center gap-1.5">
              <i className={cn("size-2 rounded-full", colours[decision])} />
              <b className="font-semibold text-fg">{counts[decision]}</b>
              {names[decision]}
            </span>
          ))}
        </span>
      ) : null}
    </div>
  );
}

export function ReviewedMark({
  title,
  reviews,
  className,
}: {
  title: string;
  reviews: readonly FinishedReview[];
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <Tooltip>
      <TooltipTrigger
        delay={100}
        render={
          <span
            data-slot="reviewed-mark"
            className={cn(
              "absolute right-1 bottom-1 grid size-4.5 place-items-center rounded-full bg-black/80 text-white after:absolute after:-inset-1",
              className,
            )}
          />
        }
      >
        <Icon name="check" size="xs" />
      </TooltipTrigger>
      <TooltipContent className="grid w-76 gap-3 p-3.5">
        <span className="grid gap-0.5">
          <b className="text-body font-semibold [overflow-wrap:anywhere]">{title}</b>
          <span className="flex items-center gap-1 text-ok">
            <Icon name="check" size="xs" />
            {t`Reviewed`}
          </span>
        </span>
        {tasksOf(reviews).map(([code, found]) => (
          <span key={code} className="grid gap-2.5 border-t border-line pt-2.5">
            <span className="truncate text-fg-dim">
              <span className="font-mono">{code}</span> · {found[0]?.task_name}
            </span>
            {found.map((review) => (
              <Review key={review.user_id} review={review} />
            ))}
          </span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

export function ReviewedThumb({
  slide,
  title,
  className,
}: {
  slide: { id: string; file: string; finished_reviews: readonly FinishedReview[] };
  title: string;
  className: string;
}) {
  return (
    <span className="relative flex-none">
      <SlideThumb slideId={slide.id} file={slide.file} className={className} />
      {slide.finished_reviews.length > 0 ? (
        <ReviewedMark
          title={title}
          reviews={slide.finished_reviews}
          className="-right-1.5 -bottom-1.5 border-2 border-surf-panel bg-fg text-surf-panel"
        />
      ) : null}
    </span>
  );
}
