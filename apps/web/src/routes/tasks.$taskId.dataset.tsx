import { createFileRoute } from "@tanstack/react-router";
import { DatasetScreen } from "../screens/dataset/dataset-screen.tsx";
import { ReviewTaskOnly } from "../shell/review-task-only.tsx";

export const Route = createFileRoute("/tasks/$taskId/dataset")({
  component: Dataset,
});

function Dataset() {
  const { taskId } = Route.useParams();
  return (
    <ReviewTaskOnly taskId={taskId} what="dataset" loadsAlong>
      <DatasetScreen taskId={taskId} />
    </ReviewTaskOnly>
  );
}
