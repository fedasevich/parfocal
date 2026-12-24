import { useGetMe, useListProjects } from "@parfocal/api-client";
import { mayRunModels } from "../viewer/viewer-access.ts";
import { okData } from "./placeholder.tsx";

export function useRunnableProjects() {
  const me = okData(useGetMe().data);
  const projects = okData(useListProjects().data) ?? [];
  const runnable = projects.filter((project) => mayRunModels(me, project));
  return {
    has: (projectId: string) => runnable.some((project) => project.id === projectId),
    pick: (projectId: string | undefined) =>
      projectId === undefined
        ? runnable[0]?.id
        : runnable.find((project) => project.id === projectId)?.id,
  };
}
