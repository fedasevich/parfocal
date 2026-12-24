import { Trans } from "@lingui/react/macro";
import { type Project, useGetMe } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { useNavigate } from "@tanstack/react-router";
import { canRunModels } from "../../viewer/run-options.ts";
import { workspaceRoleOf } from "../../viewer/viewer-access.ts";
import { okData } from "../placeholder.tsx";

export function RunModelButton({
  projects,
  picked,
  variant = "primary",
}: {
  projects: Project[];
  picked: string | undefined;
  variant?: "primary" | "default";
}) {
  const me = okData(useGetMe().data);
  const navigate = useNavigate();
  const tenantRole = workspaceRoleOf(me);
  const runnable = projects.filter(
    (project) =>
      project.archived_at === null && canRunModels({ tenantRole, projectRole: project.my_role }),
  );
  const open = (projectId: string) =>
    void navigate({ to: "/projects/$projectId/run-model", params: { projectId } });
  const only = runnable.length === 1 ? runnable[0] : undefined;
  const target = runnable.find((project) => project.id === picked) ?? only;
  const size = variant === "primary" ? "default" : "sm";
  const content = (
    <>
      <Icon name="smart" />
      <Trans>Run a model</Trans>
    </>
  );
  if (runnable.length === 0) return null;
  if (target)
    return (
      <Button variant={variant} size={size} onClick={() => open(target.id)}>
        {content}
      </Button>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant={variant} size={size}>
            {content}
            <Icon name="down" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <Trans>Run on slides in</Trans>
          </DropdownMenuLabel>
          {runnable.map((project) => (
            <DropdownMenuItem key={project.id} onClick={() => open(project.id)}>
              {project.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
