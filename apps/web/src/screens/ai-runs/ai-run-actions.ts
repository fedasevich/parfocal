import {
  type AiLaunch,
  type AiRunSlide,
  getListAiRunsQueryKey,
  retryModelRun,
} from "@parfocal/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { downloadResultSet } from "../../results/result-set-download.tsx";
import { destinations } from "../../shell/destinations.ts";
import { showUndoToast } from "../../shell/undo-toasts.tsx";

export function useAiRunActions() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const refresh = () => queryClient.invalidateQueries({ queryKey: getListAiRunsQueryKey() });
  const retry = async (projectId: string, slides: AiRunSlide[]) => {
    await Promise.all(
      slides.flatMap((slide) =>
        slide.run_id === null ? [] : [retryModelRun(projectId, slide.run_id)],
      ),
    );
    await refresh();
  };
  const runAgain = (launch: AiLaunch) =>
    void navigate({
      to: "/projects/$projectId/run-model",
      params: { projectId: launch.project_id },
      search: { slides: launch.slides.map((slide) => slide.slide_id), model: launch.model },
    });
  const download = async (launch: AiLaunch) => {
    for (const setId of launch.result_set_ids) await downloadResultSet(setId, "geojson");
  };
  const copyLink = async (launch: AiLaunch) => {
    await navigator.clipboard?.writeText(
      `${globalThis.location.origin}${destinations.aiRuns(launch.id)}`,
    );
    showUndoToast({ message: "Link copied" });
  };
  const viewerHref = (launch: AiLaunch, slide?: AiRunSlide) => {
    const target =
      slide ?? launch.slides.find((item) => item.status === "done") ?? launch.slides[0];
    return target ? destinations.slide(launch.project_id, target.slide_id) : "";
  };
  return { retry, runAgain, download, copyLink, viewerHref, refresh };
}
