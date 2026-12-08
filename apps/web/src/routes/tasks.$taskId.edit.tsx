import { createFileRoute } from "@tanstack/react-router";
import { TaskEditScreen } from "../screens/new-task/task-edit-screen.tsx";

export const Route = createFileRoute("/tasks/$taskId/edit")({
  component: EditReviewTask,
});

function EditReviewTask() {
  const { taskId } = Route.useParams();
  return <TaskEditScreen taskId={taskId} />;
}
