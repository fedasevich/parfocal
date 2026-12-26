import { useLingui } from "@lingui/react/macro";
import type { StripSlide } from "@parfocal/api-client";
import { Icon } from "@parfocal/ui/components/icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@parfocal/ui/components/tooltip";
import { formatDayMonth } from "../format.ts";
import { usePeople } from "../people.ts";

export function ReviewedMark({ slide }: { slide: StripSlide }) {
  const { t } = useLingui();
  const people = usePeople();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            data-slot="reviewed-mark"
            className="absolute right-1 bottom-1 grid size-4.5 place-items-center rounded-full bg-black/80 text-white after:absolute after:-inset-1"
          />
        }
      >
        <Icon name="check" size="xs" />
      </TooltipTrigger>
      <TooltipContent className="grid gap-0.5">
        <b className="font-semibold">{slide.label}</b>
        <span>{t`Reviewed by`}</span>
        {slide.reviews.map((review) => {
          const name = people(review.user_id)?.name ?? t`A reviewer`;
          return (
            <span key={review.user_id} className="text-fg-dim">
              {name}, {formatDayMonth(new Date(review.submitted_at))}
            </span>
          );
        })}
      </TooltipContent>
    </Tooltip>
  );
}
