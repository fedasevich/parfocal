import { Trans, useLingui } from "@lingui/react/macro";
import { useGetReviewTask } from "@parfocal/api-client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useCanStartTask } from "../../viewer/start-task-with-slide.tsx";
import { okData } from "../placeholder.tsx";
import { DeleteTaskModal } from "./delete-task-modal.tsx";

export function TaskPageMenu({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const task = okData(useGetReviewTask(taskId).data);
  const mayManage = useCanStartTask(task?.project_id ?? "", false);
  const [deleting, setDeleting] = useState(false);
  if (!task || !mayManage) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <IconButton
              icon="more"
              label={t`Task actions for ${task.code}`}
              size="sm"
              variant="secondary"
              title={t`More`}
              data-testid="task-page-menu"
            />
          }
        />
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem
            onClick={() => void navigate({ to: "/tasks/$taskId/edit", params: { taskId } })}
          >
            <Icon name="text" />
            <Trans>Edit task</Trans>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
            <Icon name="close" />
            <Trans>Delete task</Trans>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {deleting ? (
        <DeleteTaskModal
          task={{ id: task.id, code: task.code, name: task.name, projectId: task.project_id }}
          onClose={() => setDeleting(false)}
          onDeleted={(gone) =>
            void navigate({
              to: "/projects/$projectId",
              params: { projectId: gone.projectId },
              search: { tab: "tasks" },
            })
          }
        />
      ) : null}
    </>
  );
}
