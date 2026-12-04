import { useLingui } from "@lingui/react/macro";
import {
  useGetReviewTask,
  useGetSlideAgreement,
  useGetSlideNeighbours,
  useListReviewObjects,
} from "@parfocal/api-client";
import { SlideSubmittedDialog } from "@parfocal/ui/components/slide-submitted-dialog";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { holdSurveyPause } from "../../telemetry/survey-pause.ts";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { slideThumbUrl } from "../slide-thumb-url.ts";

const secondsPerObject = 14;
const autoOpenSeconds = 5;

type SlideSubmittedProps = { taskId: string; slideId: string };

type NextSlideCardProps = SlideSubmittedProps & {
  onOpenSlide: (slideId: string) => void;
  onLeave: () => void;
  onDiffer?: (() => void) | undefined;
};

const keepCached = { staleTime: Number.POSITIVE_INFINITY };

export function NextSlideCard({
  taskId,
  slideId,
  onOpenSlide,
  onLeave,
  onDiffer,
}: NextSlideCardProps) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const person = usePeople();
  const task = okData(useGetReviewTask(taskId, { query: keepCached }).data);
  const neighbours = okData(
    useGetSlideNeighbours(slideId, { from: "task", task_id: taskId }, { query: keepCached }).data,
  );
  const agreement = okData(useGetSlideAgreement(taskId, slideId).data);
  const next = neighbours?.next ?? null;
  const nextObjects = okData(
    useListReviewObjects(taskId, next?.id ?? "", {
      query: { enabled: next !== null },
    }).data,
  );
  const [left, setLeft] = useState(autoOpenSeconds);
  const [stopped, setStopped] = useState(false);
  const position = neighbours?.position ?? 0;
  const openNext = () => {
    if (next === null) onLeave();
    else onOpenSlide(next.id);
  };
  useEffect(() => holdSurveyPause(), []);
  useEffect(() => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) focused.blur();
  }, []);
  useEffect(() => {
    if (stopped || neighbours === undefined) return;
    if (left === 0) {
      openNext();
      return;
    }
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    const stop = () => setStopped(true);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") return;
      event.stopPropagation();
      const onButton = event.target instanceof Element && event.target.closest("button") !== null;
      if (event.key === "Enter") {
        if (!onButton) openNext();
      } else stop();
    };
    window.addEventListener("pointerdown", stop);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", onKey, true);
    };
  });
  if (neighbours === undefined) return null;
  const objects = nextObjects?.objects ?? [];
  const regions = objects.filter((item) => item.kind === "region").length;
  const cells = objects.length - regions;
  const minutes = Math.max(1, Math.round((objects.length * secondsPerObject) / 60));
  const other = person(agreement?.with_user_id)?.name;
  const nextSlide = nextObjects?.slide;
  const agreementText =
    other && agreement
      ? t`You and ${other} agree on ${agreement.agree} of ${agreement.total} objects. You can look at the differences later, or go on.`
      : undefined;
  const nextFolder = next?.folder_name ? ` · ${t`folder ${next.folder_name}`}` : "";
  const nextInfo =
    next === null
      ? undefined
      : {
          thumbUrl: slideThumbUrl(next.id),
          eyebrow: `Next · slide ${position + 1} of ${neighbours.total}`,
          name: `${next.label} · ${nextSlide?.stain ?? ""}${nextFolder}`,
          meta: `${regions} regions, ${cells} cells · about ${minutes} min`,
          loading: nextObjects === undefined,
        };
  const seeDifferences = () => {
    const projectId = task?.project_id;
    if (projectId) {
      void navigate({
        to: "/projects/$projectId/slides/$slideId",
        params: { projectId, slideId },
        search: { task: taskId },
      });
      onDiffer?.();
    }
  };
  return (
    <SlideSubmittedDialog
      title={t`Slide ${position} submitted`}
      agreement={agreementText}
      next={nextInfo}
      primaryLabel={next ? t`Open slide ${position + 1}` : t`Back to My work`}
      status={
        stopped
          ? t`Stays open until you pick. Your review can be changed until sign-off.`
          : t`Opens by itself in ${left} s. Your review can be changed until sign-off.`
      }
      onPrimary={openNext}
      onDiffer={seeDifferences}
      onBreak={onLeave}
      onClose={onLeave}
    />
  );
}
