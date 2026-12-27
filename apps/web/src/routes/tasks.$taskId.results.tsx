import { createFileRoute } from "@tanstack/react-router";
import { CountResultsScreen } from "../screens/count-results/count-results-screen.tsx";
import { countResultsSearch } from "../search/route-searches.ts";

export const Route = createFileRoute("/tasks/$taskId/results")({
  validateSearch: countResultsSearch,
  component: CountResults,
});

function CountResults() {
  const { taskId } = Route.useParams();
  const { slide } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CountResultsScreen
      taskId={taskId}
      slideId={slide}
      onSlide={(next) => void navigate({ search: { slide: next }, replace: true })}
    />
  );
}
