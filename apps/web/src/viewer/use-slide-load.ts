import {
  useGetFolder,
  useGetProject,
  useGetReviewTask,
  useListDecisions,
  useListMySlides,
  useListProjectSlides,
  useListSlideResultSets,
} from "@parfocal/api-client";
import { okData } from "../screens/placeholder.tsx";
import { useProjectSlideRows } from "./project-slide-rows.ts";
import { type SlideLoad, shapeSlideLoad } from "./slide-load.ts";

export type SlideLoadState =
  | { readonly state: "loading" }
  | { readonly state: "failed" }
  | { readonly state: "ready"; readonly load: SlideLoad; readonly folderKnown: boolean };

export function useSlideLoad(
  projectId: string,
  slideId: string,
  taskId: string | undefined,
): SlideLoadState {
  const projectQuery = useGetProject(projectId);
  const slidesQuery = useListMySlides({ project_id: projectId });
  const projectSlidesQuery = useListProjectSlides(projectId);
  const resultSetsQuery = useListSlideResultSets(slideId);
  const project = okData(projectQuery.data);
  const everySlide = useProjectSlideRows(projectId);
  const firstSlides = okData(slidesQuery.data)?.slides;
  const onFirstPage = firstSlides?.some((slide) => slide.id === slideId) ?? false;
  const slides = onFirstPage ? firstSlides : (everySlide.data ?? firstSlides);
  const projectSlides = okData(projectSlidesQuery.data);
  const folderId = projectSlides?.find((slide) => slide.id === slideId)?.folder?.id ?? undefined;
  const folderQuery = useGetFolder(projectId, folderId ?? "", {
    query: { enabled: folderId !== undefined },
  });
  const wantsTask = taskId !== undefined;
  const taskQuery = useGetReviewTask(taskId ?? "", { query: { enabled: wantsTask } });
  const decisionsQuery = useListDecisions(taskId ?? "", slideId, undefined, {
    query: { enabled: wantsTask && okData(taskQuery.data)?.kind === "review" },
  });
  if (project === undefined || slides === undefined || projectSlides === undefined) {
    const failed = projectQuery.isError || slidesQuery.isError || projectSlidesQuery.isError;
    return { state: failed ? "failed" : "loading" };
  }
  return {
    state: "ready",
    folderKnown: folderId === undefined || !folderQuery.isPending,
    load: shapeSlideLoad({
      project,
      slideId,
      slides,
      projectSlides,
      folderDetail: okData(folderQuery.data),
      resultSets: okData(resultSetsQuery.data) ?? [],
      task: okData(taskQuery.data),
      decisions: okData(decisionsQuery.data) ?? [],
    }),
  };
}
