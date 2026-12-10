import { HttpResponse, http, type RequestHandler } from "msw";
import type { ProjectRename, ResultSetChange } from "../generated/api.ts";
import { toResultSetDetail } from "./project-handlers.ts";
import { recordEdit, withEdits } from "./result-set-edit-log.ts";
import { projectResultSets } from "./work-handlers.ts";

const notFound = (title: string) =>
  HttpResponse.json({ code: "not-found", title }, { status: 404 });

export const resultSetEditHandlers = (): RequestHandler[] => [
  http.patch<{ resultSetId: string }>(
    "*/api/result-sets/:resultSetId",
    async ({ params, request }) => {
      const change = (await request.json()) as ResultSetChange;
      const detail = toResultSetDetail(params.resultSetId);
      if (detail === undefined) return notFound("Result set not found");
      recordEdit({
        kind: "set",
        id: params.resultSetId,
        ...(change.name ? { name: change.name } : {}),
        ...(change.note === undefined || change.note === null ? {} : { note: change.note }),
      });
      return HttpResponse.json(withEdits([detail])[0]);
    },
  ),
  http.post<{ projectId: string }>(
    "*/api/projects/:projectId/result-sets/rename",
    async ({ params, request }) => {
      const change = (await request.json()) as ProjectRename;
      const matching = withEdits(projectResultSets(params.projectId)).filter(
        (set) => set.name.toLowerCase() === change.from_name.toLowerCase(),
      );
      if (matching.length === 0) return notFound("No result set has that name");
      recordEdit({
        kind: "project",
        projectId: params.projectId,
        from: change.from_name,
        name: change.name,
        ...(change.note === undefined || change.note === null ? {} : { note: change.note }),
      });
      return HttpResponse.json({ renamed: matching.length });
    },
  ),
];
