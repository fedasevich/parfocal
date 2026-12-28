import { getResponse, HttpResponse, http, type RequestHandler } from "msw";
import type { AnnotateSlideStatus, ListedSlideStatus, ReviewTaskDetail } from "../generated/api.ts";

export function taskCheckStatusesHandler(others: RequestHandler[]): RequestHandler {
  return http.get<{ taskId: string }>(
    "*/api/review-tasks/:taskId/check-statuses",
    async ({ params, request }) => {
      const ask = (path: string) =>
        getResponse(others, new Request(new URL(path, request.url), { headers: request.headers }));
      const detail = await ask(`/api/review-tasks/${params.taskId}`);
      if (!detail?.ok) return detail;
      const { slides } = (await detail.json()) as ReviewTaskDetail;
      const listed = await Promise.all(
        slides.map(async ({ slide_id }): Promise<ListedSlideStatus | null> => {
          const found = await ask(
            `/api/review-tasks/${params.taskId}/slides/${slide_id}/check-status`,
          );
          return found?.ok
            ? { slide_id, status: (await found.json()) as AnnotateSlideStatus, refused: null }
            : null;
        }),
      );
      return HttpResponse.json(listed.filter((each) => each !== null));
    },
  );
}
