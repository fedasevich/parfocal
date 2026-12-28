import { createFileRoute } from "@tanstack/react-router";
import { commentsSearch } from "../search/route-searches.ts";
import { loadViewerEngine } from "../viewer/load-engine.ts";
import { TaskSlideRedirect } from "../viewer/task-slide-redirect.tsx";

export const Route = createFileRoute("/tasks/$taskId/comments")({
  validateSearch: commentsSearch,
  loader: loadViewerEngine,
  component: CommentsRoute,
});

function CommentsRoute() {
  const { taskId } = Route.useParams();
  const { slide, thread } = Route.useSearch();
  return (
    <TaskSlideRedirect
      taskId={taskId}
      slideId={slide}
      place={{ mode: "guided", tab: "comments", ...(thread ? { object: thread } : {}) }}
    />
  );
}
