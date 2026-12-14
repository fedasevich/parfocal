import type { Me } from "@parfocal/api-client";

export function canCreateProjects(me: Me | undefined): boolean {
  const membership = me?.workspaces.find((item) => item.tenant_id === me.active_tenant_id);
  return membership?.role !== "study-participant";
}

export function seesAiRuns(me: Me | undefined, projects: number): boolean {
  return me !== undefined && projects > 0 && canCreateProjects(me);
}
