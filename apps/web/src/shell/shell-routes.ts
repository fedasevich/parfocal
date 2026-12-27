export const shellRouteIds: ReadonlySet<string> = new Set([
  "/",
  "/my-work",
  "/notifications",
  "/search",
  "/projects/new",
  "/projects/$projectId/",
  "/projects/$projectId/folders/$folderId/upload",
  "/projects/$projectId/jobs/$jobId",
  "/projects/$projectId/run-model",
  "/projects/$projectId/tasks/new",
  "/projects/$projectId/upload",
  "/team",
  "/ai-runs",
  "/settings/$section",
  "/tasks/$taskId/edit",
  "/tasks/$taskId/disagreements",
  "/tasks/$taskId/sign-off",
  "/tasks/$taskId/evaluation",
  "/tasks/$taskId/regions",
  "/tasks/$taskId/results",
  "/tasks/$taskId/dataset",
  "/kpi",
  "/study/console",
  "/go/$notificationId",
]);

export const foldedShellRouteIds: ReadonlySet<string> = new Set<string>([
  "/projects/$projectId/tasks/new",
  "/projects/$projectId/upload",
  "/tasks/$taskId/edit",
  "/tasks/$taskId/evaluation",
  "/tasks/$taskId/regions",
  "/tasks/$taskId/results",
]);

export function inGlobalShell(match: { routeId: string }): boolean {
  return shellRouteIds.has(match.routeId);
}
