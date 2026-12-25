import type { Me, Project, ProjectRole, Role, TaskKind } from "@parfocal/api-client";
import { permissionMatrix } from "../screens/admin/permission-matrix.generated.ts";
import { canRunModels } from "./run-options.ts";

export type WorkspaceRole = Role;

export type ReadOnlyReason = "no-review-right" | "withdrawn" | "not-assigned" | "signed-off";

export type ViewerAccess =
  | { readonly kind: "edit" }
  | { readonly kind: "read-only"; readonly reason: ReadOnlyReason };

export type ViewerAccessFacts = {
  readonly role: WorkspaceRole | undefined;
  readonly projectRole: ProjectRole | undefined;
  readonly taskKind: TaskKind | undefined;
  readonly assigned: boolean | undefined;
  readonly withdrawn: boolean;
  readonly signedOff: boolean;
};

export const editAccess: ViewerAccess = { kind: "edit" };

const readOnly = (reason: ReadOnlyReason): ViewerAccess => ({ kind: "read-only", reason });

const reviewGrants = permissionMatrix.find((row) => row.key === "review");

export const matrixKeyOf = (role: WorkspaceRole) =>
  role === "study-participant" ? "studyParticipant" : role;

export function holdsReviewRight(role: WorkspaceRole): boolean {
  const grant = reviewGrants?.[matrixKeyOf(role)];
  return grant === "y" || grant === "o";
}

export function holdsEditProjectsRight(role: WorkspaceRole): boolean {
  return permissionMatrix.find((row) => row.key === "edit-projects")?.[matrixKeyOf(role)] === "y";
}

export function readsWholeProject(
  role: WorkspaceRole | undefined,
  projectRole: ProjectRole | undefined,
): boolean {
  if (projectRole !== undefined) return projectRole !== "reviewer";
  if (role === undefined) return false;
  return permissionMatrix.find((row) => row.key === "see-slides")?.[matrixKeyOf(role)] === "y";
}

export function mayManageTasks(
  role: WorkspaceRole | undefined,
  projectRole: ProjectRole | undefined,
): boolean {
  if (projectRole !== undefined) return projectRole === "owner";
  return role !== undefined && holdsEditProjectsRight(role);
}

type OpenProject = Pick<Project, "my_role" | "archived_at">;

export function ownsOpenProject(project: OpenProject | undefined): boolean {
  return project?.my_role === "owner" && project.archived_at === null;
}

export function mayChangeProjects(me: Me | undefined): boolean {
  const role = workspaceRoleOf(me);
  return role !== undefined && holdsEditProjectsRight(role);
}

export function mayChangeProject(me: Me | undefined, project: OpenProject | undefined): boolean {
  return ownsOpenProject(project) && mayChangeProjects(me);
}

export function mayRunModels(me: Me | undefined, project: OpenProject | undefined): boolean {
  return (
    ownsOpenProject(project) &&
    canRunModels({ tenantRole: workspaceRoleOf(me), projectRole: project?.my_role })
  );
}

export function workspaceRoleOf(me: Me | undefined): WorkspaceRole | undefined {
  return me?.workspaces.find((item) => item.tenant_id === me.active_tenant_id)?.role;
}

export function viewerAccessOf(facts: ViewerAccessFacts): ViewerAccess {
  if (facts.role !== undefined && !holdsReviewRight(facts.role)) return readOnly("no-review-right");
  if (facts.projectRole === "viewer") return readOnly("no-review-right");
  if (facts.taskKind === undefined) return editAccess;
  if (facts.withdrawn) return readOnly("withdrawn");
  const owner = facts.projectRole === "owner";
  if (facts.taskKind === "annotate" && facts.signedOff && owner) return editAccess;
  if (facts.assigned === false) return readOnly("not-assigned");
  if (facts.signedOff) return readOnly("signed-off");
  return editAccess;
}

export function isReadOnly(access: ViewerAccess): boolean {
  return access.kind === "read-only";
}

export function lookOnlyLayer(access: ViewerAccess): boolean {
  return access.kind === "read-only" && access.reason !== "signed-off";
}

const refusalCodes: Record<ReadOnlyReason, string> = {
  "no-review-right": "no-review-right",
  withdrawn: "task-withdrawn",
  "not-assigned": "not-assigned-notice",
  "signed-off": "task-signed-off",
};

export function readOnlyCodeOf(access: ViewerAccess): string | undefined {
  return access.kind === "read-only" ? refusalCodes[access.reason] : undefined;
}

export function assignedTo(
  slides: readonly { readonly slide_id: string; readonly reviewer_ids: readonly string[] }[],
  slideId: string,
  me: string | undefined,
): boolean | undefined {
  if (me === undefined) return undefined;
  const entry = slides.find((slide) => slide.slide_id === slideId);
  return entry === undefined ? undefined : entry.reviewer_ids.includes(me);
}
