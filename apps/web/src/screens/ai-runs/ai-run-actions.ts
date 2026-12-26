import {
  type AiLaunch,
  type AiRunSlide,
  getListAiRunsQueryKey,
  retryModelRun,
} from "@parfocal/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { downloadResultSet } from "../../results/result-set-download.tsx";
import { destinations } from "../../shell/destinations.ts";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import { tellFailure } from "../tell-failure.ts";

export function useAiRunActions() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState<string | null>(null);
  const track = async (key: string, work: () => Promise<unknown>) => {
    setPending(key);
    try {
      await work();
    } catch (error) {
      tellFailure(error);
    } finally {
      setPending(null);
    }
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: getListAiRunsQueryKey() });
  const retryKey = (slides: AiRunSlide[]) => `retry:${slides.map((slide) => slide.run_id).join()}`;
  const retry = (projectId: string, slides: AiRunSlide[]) =>
    track(retryKey(slides), async () => {
      const answers = await Promise.allSettled(
        slides.flatMap((slide) =>
          slide.run_id === null ? [] : [retryModelRun(projectId, slide.run_id)],
        ),
      );
      await refresh();
      const refused = answers.find((answer) => answer.status === "rejected");
      if (refused) throw refused.reason;
    });
  const runAgain = (launch: AiLaunch) =>
    void navigate({
      to: "/projects/$projectId/run-model",
      params: { projectId: launch.project_id },
      search: { slides: launch.slides.map((slide) => slide.slide_id), model: launch.model },
    });
  const download = (launch: AiLaunch) =>
    track(`download:${launch.id}`, async () => {
      for (const setId of launch.result_set_ids) await downloadResultSet(setId, "geojson");
    });
  const copyLink = (launch: AiLaunch) =>
    track(`copy:${launch.id}`, async () => {
      await navigator.clipboard?.writeText(
        `${globalThis.location.origin}${destinations.aiRuns(launch.id)}`,
      );
      showUndoToast({ message: "Link copied" });
    });
  const retrying = (slides: AiRunSlide[]) => pending === retryKey(slides);
  const downloading = (launch: AiLaunch) => pending === `download:${launch.id}`;
  const copying = (launch: AiLaunch) => pending === `copy:${launch.id}`;
  const viewerHref = (launch: AiLaunch, slide?: AiRunSlide) => {
    const target =
      slide ?? launch.slides.find((item) => item.status === "done") ?? launch.slides[0];
    return target ? destinations.slide(launch.project_id, target.slide_id) : "";
  };
  return {
    retry,
    runAgain,
    download,
    copyLink,
    viewerHref,
    refresh,
    retrying,
    downloading,
    copying,
  };
}
