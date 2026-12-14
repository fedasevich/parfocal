import { createFileRoute } from "@tanstack/react-router";
import { AiRunsScreen } from "../screens/ai-runs/ai-runs-screen.tsx";
import { aiRunsSearch } from "../search/route-searches.ts";

export const Route = createFileRoute("/ai-runs")({
  validateSearch: aiRunsSearch,
  component: AiRuns,
});

function AiRuns() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AiRunsScreen
      openRun={search.run}
      onOpenRun={(run) => void navigate({ replace: true, search: { run } })}
    />
  );
}
