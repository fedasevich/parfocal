import { useGetFirstRead, useGetMe, useGetReviewTask } from "@parfocal/api-client";
import { useEverySlide } from "../every-slide.ts";
import { okData } from "../screens/placeholder.tsx";
import { blindedOn } from "./blinded.ts";

export function useBlindedOn(taskId: string | undefined, slideId: string): boolean {
  const me = okData(useGetMe().data)?.user_id;
  const inTask = taskId !== undefined;
  const task = okData(useGetReviewTask(taskId ?? "", { query: { enabled: inTask } }).data);
  const projectId = task?.project_id ?? "";
  const firstRead = useGetFirstRead(taskId ?? "", slideId, undefined, {
    query: {
      enabled: inTask && task?.ai_hidden_first_read === true,
      retry: false,
      retryOnMount: false,
      refetchOnMount: false,
    },
  });
  const mySlides = useEverySlide(
    { project_id: projectId },
    { enabled: projectId !== "" && task?.blinded === true },
  ).slides;
  const myState = mySlides
    ?.find((slide) => slide.id === slideId)
    ?.reviews.find((review) => review.task_id === taskId && review.user_id === me)?.state;
  return blindedOn({
    taskId,
    slideId,
    me,
    task,
    firstReadRecorded: firstRead.isSuccess,
    myState,
  });
}
