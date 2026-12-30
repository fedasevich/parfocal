import { useLingui } from "@lingui/react/macro";
import { useGetReviewTask, useGetSlideNeighbours } from "@parfocal/api-client";
import { SlideSubmittedDialog } from "@parfocal/ui/components/slide-submitted-dialog";
import { useNavigate } from "@tanstack/react-router";
import { okData } from "../../screens/placeholder.tsx";
import { slideThumbUrl } from "../../screens/slide-thumb-url.ts";

export function CountSubmitted({
  taskId,
  slideId,
  onNext,
  onClose,
}: {
  taskId: string;
  slideId: string;
  onNext: (() => void) | null;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const task = okData(useGetReviewTask(taskId).data);
  const neighbours = okData(useGetSlideNeighbours(slideId, { from: "task", task_id: taskId }).data);
  const place = (task?.slides.findIndex((item) => item.slide_id === slideId) ?? 0) + 1;
  const total = task?.slides.length ?? 0;
  const next = onNext === null ? undefined : task?.slides[place];
  const label = neighbours?.next?.id === next?.slide_id ? neighbours?.next?.label : undefined;
  const leave = () => void navigate({ to: "/my-work" });
  return (
    <SlideSubmittedDialog
      title={t`Slide ${place} submitted`}
      next={
        next === undefined
          ? undefined
          : {
              thumbUrl: slideThumbUrl(next.slide_id),
              eyebrow: t`Next, slide ${place + 1} of ${total}`,
              name: label ?? t`Slide ${place + 1}`,
              meta: t`Counting stained cells`,
            }
      }
      primaryLabel={onNext === null ? t`Back to My work` : t`Open slide ${place + 1}`}
      status={t`Stays open until you pick. A project owner can open the count again.`}
      onPrimary={onNext ?? leave}
      onBreak={leave}
      onClose={onClose}
    />
  );
}
