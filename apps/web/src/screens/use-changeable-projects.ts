import { useGetMe, useListProjects } from "@parfocal/api-client";
import { mayChangeProject } from "../shell/project-creation.ts";
import { okData } from "./placeholder.tsx";

export function useChangeableProjects() {
  const me = okData(useGetMe().data);
  const projects = okData(useListProjects().data) ?? [];
  const changeable = projects.filter((project) => mayChangeProject(me, project));
  return {
    pick: (current: string | undefined) =>
      (changeable.find((project) => project.id === current) ?? changeable[0])?.id,
  };
}
