import { createFileRoute } from "@tanstack/react-router";
import { guidedSearch } from "../search/route-searches.ts";
import { loadViewerEngine } from "../viewer/load-engine.ts";
import { placeOfGuidedScene } from "../viewer/old-scenes.ts";
import { TaskSlideRedirect } from "../viewer/task-slide-redirect.tsx";

export const Route = createFileRoute("/tasks/$taskId/guided")({
  validateSearch: guidedSearch,
  loader: loadViewerEngine,
  component: GuidedRoute,
});

function GuidedRoute() {
  const { taskId } = Route.useParams();
  const { slide, scene } = Route.useSearch();
  return <TaskSlideRedirect taskId={taskId} slideId={slide} place={placeOfGuidedScene(scene)} />;
}
