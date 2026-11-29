import { useNavigate } from "@tanstack/react-router";
import { GuidedReview } from "./guided-review.tsx";
import { NextSlideCard } from "./next-slide-card.tsx";

type SlideSubmittedProps = { taskId: string; slideId: string };

export function SlideSubmitted({ taskId, slideId }: SlideSubmittedProps) {
  const navigate = useNavigate();
  return (
    <div className="relative">
      <GuidedReview
        taskId={taskId}
        slideId={slideId}
        scene="done"
        submitted
        behind
        tab="review"
        onTabChange={() => undefined}
      />
      <NextSlideCard
        taskId={taskId}
        slideId={slideId}
        onOpenSlide={(next) =>
          void navigate({
            to: "/tasks/$taskId/guided",
            params: { taskId },
            search: { slide: next },
          })
        }
        onLeave={() => void navigate({ to: "/my-work" })}
      />
    </div>
  );
}
