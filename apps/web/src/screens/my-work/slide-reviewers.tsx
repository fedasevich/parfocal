import { useLingui } from "@lingui/react/macro";
import type { SlideReview } from "@parfocal/api-client";
import { AvatarStack, Person, type PersonInfo } from "@parfocal/ui/components/person";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import { personProp, usePeople } from "../people.ts";

export const reviewWords: Record<string, { word: string; tone: string }> = {
  "in-review": { word: "in review", tone: "text-accent" },
  submitted: { word: "submitted", tone: "text-ok" },
  assigned: { word: "assigned", tone: "text-fg-faint" },
};

const isSubmitted = (review: SlideReview) =>
  review.state !== "assigned" && review.state !== "in-review";

const stateWord = (review: SlideReview) => reviewWords[review.state]?.word ?? review.state;

function groupByTask(reviews: SlideReview[]) {
  const groups = new Map<string, { code: string; reviews: SlideReview[] }>();
  for (const review of reviews) {
    const group = groups.get(review.task_id) ?? { code: review.task_code, reviews: [] };
    group.reviews.push(review);
    groups.set(review.task_id, group);
  }
  return [...groups.entries()].map(([taskId, group]) => ({ taskId, ...group }));
}

export function SlideReviewers({ reviews }: { reviews: SlideReview[] }) {
  const { t } = useLingui();
  const people = usePeople();
  const groups = groupByTask(reviews);
  if (groups.length <= 1 && reviews.length <= 2) {
    return (
      <>
        {reviews.map((review) => (
          <span key={`${review.task_id}-${review.user_id}`} className="my-0.75 flex">
            <Person {...personProp(people(review.user_id))} size={22} sub={stateWord(review)} />
          </span>
        ))}
      </>
    );
  }
  const submitted = reviews.filter(isSubmitted).length;
  const faces = [...new Set(reviews.map((review) => review.user_id))]
    .map((userId) => people(userId))
    .filter((person): person is PersonInfo => person !== undefined);
  const summary = t`${submitted} of ${reviews.length} reviews submitted`;
  const taskCount = groups.length === 1 ? t`1 task` : t`${groups.length} tasks`;
  return (
    <Popover>
      <PopoverTrigger
        data-testid="slide-reviews"
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        className="flex max-w-full cursor-pointer flex-col items-start gap-1 rounded-control border-0 bg-transparent p-0.5 text-left font-[inherit] text-body-sm text-fg-dim hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {faces.length > 0 ? <AvatarStack people={faces} max={4} size={22} /> : null}
        <span className="flex flex-wrap gap-x-1">
          <span className="whitespace-nowrap">{summary}</span>
          <span className="whitespace-nowrap">· {taskCount}</span>
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-80 w-72 overflow-y-auto"
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <div data-testid="slide-reviews-by-task" className="flex flex-col gap-3">
          {groups.map((group) => (
            <section key={group.taskId} className="flex flex-col gap-1.5">
              <h4 className="m-0 border-b border-line pb-1 font-mono text-body-sm font-semibold text-fg">
                {group.code}
              </h4>
              {group.reviews.map((review) => (
                <span key={review.user_id} className="flex">
                  <Person
                    {...personProp(people(review.user_id))}
                    size={22}
                    sub={stateWord(review)}
                  />
                </span>
              ))}
            </section>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
