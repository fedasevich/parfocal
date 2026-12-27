import type { ListAuditEventsParams, NamedAuditEvent } from "@parfocal/api-client";

export type AuditPeriod = "today" | "week" | "month";

export type AuditFilter = {
  person?: string | undefined;
  project?: string | undefined;
  period?: AuditPeriod | undefined;
  group?: string | undefined;
};

export const defaultAuditFilter: AuditFilter = { period: "today" };

const quietActions = new Set(["slide.opened", "decision.changed-after-sign-off"]);
const recentActivityShown = 6;

export function recentActivity(events: NamedAuditEvent[]): NamedAuditEvent[] {
  return events
    .filter((event) => !quietActions.has(event.action))
    .toSorted((a, b) => b.occurred_at.localeCompare(a.occurred_at))
    .slice(0, recentActivityShown);
}

export const auditPeriods: { value: AuditPeriod; label: string; days: number }[] = [
  { value: "today", label: "Today", days: 0 },
  { value: "week", label: "Last 7 days", days: 6 },
  { value: "month", label: "Last 30 days", days: 29 },
];

export const auditGroups: { value: string; label: string }[] = [
  { value: "user.", label: "Sign-in" },
  { value: "member.", label: "People and roles" },
  { value: "invitation.", label: "Invitations" },
  { value: "project.", label: "Projects" },
  { value: "case.", label: "Cases" },
  { value: "slide.", label: "Slides" },
  { value: "task.", label: "Tasks" },
  { value: "review.", label: "Reviews" },
  { value: "tenant.", label: "Workspace and security" },
  { value: "api-token.", label: "API tokens" },
  { value: "audit.", label: "Audit exports" },
];

export function periodTitle(period: AuditPeriod | undefined): string {
  return auditPeriods.find((item) => item.value === period)?.label ?? "Any time";
}

export function auditParams(filter: AuditFilter, today: Date): ListAuditEventsParams {
  const params: ListAuditEventsParams = {};
  if (filter.person) params.person = filter.person;
  if (filter.project) params.project_id = filter.project;
  if (filter.group) params.action_prefix = filter.group;
  const period = auditPeriods.find((item) => item.value === filter.period);
  if (period) {
    const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - period.days);
    params.since = since.toISOString();
  }
  return params;
}

const auditLabels: Record<string, string> = {
  "user.signed-in": "Signed in",
  "user.signed-out": "Signed out",
  "user.sso-linked": "Linked their organisation sign-in",
  "user.tour-role-switched": "Switched to a role account for the tour",
  "user.tour-role-returned": "Returned from a role account to their own",
  "user.sessions-ended": "Ended their sessions",
  "user.profile-changed": "Changed their profile",
  "member.added": "Added a member",
  "member.role-changed": "Changed a role",
  "member.admin-rights-given": "Gave admin rights",
  "member.admin-rights-removed": "Removed admin rights",
  "invitation.created": "Invited someone",
  "invitation.revoked": "Withdrew an invitation",
  "invitation.resent": "Sent an invitation again",
  "invitation.accepted": "Accepted an invitation",
  "tenant.settings-changed": "Changed the workspace settings",
  "tenant.session-policy-changed": "Changed the lock times",
  "tenant.security-contact-changed": "Changed the security contact",
  "project.created": "Created a project",
  "project.changed": "Changed a project",
  "project.privacy-changed": "Changed the privacy of a project",
  "project.archived": "Archived a project",
  "project.emergency-access": "Used emergency access",
  "case.created": "Created a case",
  "case.opened": "Opened a case",
  "case.patient-viewed": "Viewed patient details",
  "slide.opened": "Opened a slide",
  "slide.read-in-place": "Read a slide in place",
  "slide.restricted-image-viewed": "Viewed a restricted image",
  "slide.copied": "Copied a slide",
  "task.created": "Created a task",
  "task.review-submitted": "Submitted a review",
  "task.signed-off": "Signed off a task",
  "task.reopened": "Reopened a task",
  "task.withdrawn": "Withdrew a task",
  "task.restored": "Restored a task",
  "task.deleted": "Deleted a task",
  "task.count-changed": "Changed a count",
  "task.count-submitted": "Submitted a count",
  "task.count-reopened": "Reopened a count",
  "review.decision-set": "Set a decision",
  "review.decision-cleared": "Cleared a decision",
  "review.object-decided": "Decided on an AI object",
  "review.object-decision-cleared": "Cleared a decision on an AI object",
  "decision.changed-after-sign-off": "Changed a decision after sign-off",
  "annotation.created": "Drew a shape",
  "annotation.changed": "Changed a drawn shape",
  "annotation.deleted": "Deleted a drawn shape",
  "annotation.restored": "Restored a drawn shape",
  "annotation.imported": "Imported drawn shapes",
  "painted-map.deleted": "Deleted a painted map",
  "audit.exported": "Exported the audit log",
  "result-set.downloaded": "Downloaded a result set",
  "service-account.created": "Created a service account",
  "api-token.issued": "Issued an API token",
  "api-token.revoked": "Revoked an API token",
  "webhook.rejected": "Rejected a call with a bad signature",
};

export function auditLabel(action: string): string {
  const known = auditLabels[action];
  if (known) return known;
  const area = (action.split(".")[0] ?? action).replaceAll("-", " ");
  return `${area.charAt(0).toUpperCase()}${area.slice(1)} event`;
}

export type AuditSlideRef = { projectId: string; slideId: string };

export function auditSlideRef(event: { action: string; details: string }): AuditSlideRef | null {
  if (!event.action.startsWith("annotation.")) return null;
  try {
    const details: unknown = JSON.parse(event.details);
    if (typeof details !== "object" || details === null) return null;
    const { project_id: projectId, slide_id: slideId } = details as Record<string, unknown>;
    return typeof projectId === "string" && typeof slideId === "string"
      ? { projectId, slideId }
      : null;
  } catch {
    return null;
  }
}

export function auditFileName(at: Date): string {
  const day = [at.getFullYear(), at.getMonth() + 1, at.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  return `parfocal-audit-${day}.json`;
}
