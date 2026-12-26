import { createFileRoute } from "@tanstack/react-router";
import { TaskRegionsScreen } from "../screens/measurements/task-regions-screen.tsx";

export const Route = createFileRoute("/tasks/$taskId/regions")({
  component: TaskRegions,
});

function TaskRegions() {
  const { taskId } = Route.useParams();
  return <TaskRegionsScreen taskId={taskId} />;
}
