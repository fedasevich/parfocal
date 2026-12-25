import type { Me, Project } from "@parfocal/api-client";

const roleIn = (me: Me | undefined) =>
  me?.workspaces.find((item) => item.tenant_id === me.active_tenant_id)?.role;

export function canCreateProjects(me: Me | undefined): boolean {
  return roleIn(me) !== "study-participant";
}

export function mayChangeProjects(me: Me | undefined): boolean {
  const role = roleIn(me);
  return role === "researcher" || role === "study-participant";
}

export function mayChangeProject(
  me: Me | undefined,
  project: Pick<Project, "my_role" | "archived_at">,
): boolean {
  return mayChangeProjects(me) && project.my_role === "owner" && project.archived_at === null;
}

export function seesAiRuns(me: Me | undefined, projects: number): boolean {
  return me !== undefined && projects > 0 && canCreateProjects(me);
}
