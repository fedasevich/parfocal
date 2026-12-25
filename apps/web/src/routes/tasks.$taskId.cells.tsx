import { createFileRoute } from "@tanstack/react-router";
import { cellsSearch } from "../search/route-searches.ts";
import { loadViewerEngine } from "../viewer/load-engine.ts";
import { TaskSlideRedirect } from "../viewer/task-slide-redirect.tsx";

export const Route = createFileRoute("/tasks/$taskId/cells")({
  validateSearch: cellsSearch,
  loader: loadViewerEngine,
  component: CellsOnTheSlide,
});

function CellsOnTheSlide() {
  const { taskId } = Route.useParams();
  const { slide } = Route.useSearch();
  return <TaskSlideRedirect taskId={taskId} slideId={slide} place={{ mode: "cells" }} />;
}
