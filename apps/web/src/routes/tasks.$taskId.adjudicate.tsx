import { createFileRoute } from "@tanstack/react-router";
import { AdjudicatorView } from "../screens/disagreements/adjudicator-view.tsx";
import { ReviewTaskOnly } from "../shell/review-task-only.tsx";

export const Route = createFileRoute("/tasks/$taskId/adjudicate")({
  component: Adjudicate,
});

function Adjudicate() {
  const { taskId } = Route.useParams();
  return (
    <ReviewTaskOnly taskId={taskId} what="disagreements" loadsAlong>
      <AdjudicatorView taskId={taskId} />
    </ReviewTaskOnly>
  );
}
