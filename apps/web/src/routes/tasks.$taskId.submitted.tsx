import { createFileRoute } from "@tanstack/react-router";
import { submittedSearch } from "../search/route-searches.ts";
import { TaskSlideRedirect } from "../viewer/task-slide-redirect.tsx";

export const Route = createFileRoute("/tasks/$taskId/submitted")({
  validateSearch: submittedSearch,
  component: Submitted,
});

function Submitted() {
  const { taskId } = Route.useParams();
  const { slide } = Route.useSearch();
  return <TaskSlideRedirect taskId={taskId} slideId={slide} place={{ mode: "review" }} />;
}
