import { Trans, useLingui } from "@lingui/react/macro";
import { useGetMe, useGetProject } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { useNavigate } from "@tanstack/react-router";
import { okData } from "../screens/placeholder.tsx";
import { canRunModels } from "./run-options.ts";
import { mayManageTasks, readsWholeProject, workspaceRoleOf } from "./viewer-access.ts";

export function useCanStartTask(projectId: string, inTask: boolean): boolean {
  const me = okData(useGetMe().data);
  const project = okData(useGetProject(projectId).data);
  if (inTask || me === undefined || project === undefined) return false;
  return mayManageTasks(workspaceRoleOf(me), project.my_role ?? undefined);
}

export function useCanRunModels(projectId: string): boolean {
  const me = okData(useGetMe().data);
  const project = okData(useGetProject(projectId).data);
  return canRunModels({ tenantRole: workspaceRoleOf(me), projectRole: project?.my_role });
}

export function useReadsWholeProject(projectId: string): boolean {
  const me = okData(useGetMe().data);
  const project = okData(useGetProject(projectId).data);
  return readsWholeProject(workspaceRoleOf(me), project?.my_role ?? undefined);
}

export function StartTaskWithSlide({
  projectId,
  slideId,
  resultSetId,
  inTask,
  iconWhenNarrow = false,
}: {
  projectId: string;
  slideId: string;
  resultSetId: string | undefined;
  inTask: boolean;
  iconWhenNarrow?: boolean;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const allowed = useCanStartTask(projectId, inTask);
  if (!allowed) return null;
  return (
    <Button
      variant="secondary"
      data-testid="start-task-with-slide"
      title={t`Open the new task form with this slide and its result set filled in`}
      onClick={() =>
        void navigate({
          to: "/projects/$projectId/tasks/new",
          params: { projectId },
          search: {
            step: "kind",
            slide: slideId,
            ...(resultSetId === undefined ? {} : { resultSet: resultSetId }),
          },
        })
      }
    >
      <Icon name="users" />
      <span className={iconWhenNarrow ? "max-lg:sr-only" : undefined}>
        <Trans>Start a task with this slide</Trans>
      </span>
    </Button>
  );
}
