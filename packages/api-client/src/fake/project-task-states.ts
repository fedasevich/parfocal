import { getResponse, HttpResponse, http, type RequestHandler } from "msw";
import type {
  ListedTaskStates,
  ReviewTask,
  ReviewTaskDetail,
  TaskStates,
} from "../generated/api.ts";

export function projectTaskStatesHandler(others: RequestHandler[]): RequestHandler {
  return http.get<{ projectId: string }>(
    "*/api/projects/:projectId/review-task-states",
    async ({ params, request }) => {
      const ask = (path: string) =>
        getResponse(others, new Request(new URL(path, request.url), { headers: request.headers }));
      const listed = await ask(`/api/projects/${params.projectId}/review-tasks`);
      if (!listed?.ok) return listed;
      const tasks = (await listed.json()) as ReviewTask[];
      const states = await Promise.all(
        tasks.map(async ({ id }): Promise<ListedTaskStates | null> => {
          const [found, detail] = await Promise.all([
            ask(`/api/review-tasks/${id}/states`),
            ask(`/api/review-tasks/${id}`),
          ]);
          if (!found?.ok) return null;
          const first = detail?.ok
            ? ((await detail.json()) as ReviewTaskDetail).slides[0]
            : undefined;
          return {
            ...((await found.json()) as TaskStates),
            first_slide_id: first?.slide_id ?? null,
            first_result_set_id: first?.result_set_id ?? null,
          };
        }),
      );
      return HttpResponse.json(states.filter((each) => each !== null));
    },
  );
}
