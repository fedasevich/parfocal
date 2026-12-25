import { createFileRoute, redirect } from "@tanstack/react-router";
import { TeamScreen } from "../screens/team/team-screen.tsx";
import { teamSearch } from "../search/route-searches.ts";

export const Route = createFileRoute("/team")({
  validateSearch: teamSearch,
  beforeLoad: ({ search }) => {
    if (search.tab === "done") {
      throw redirect({ to: "/my-work", search: {}, replace: true });
    }
  },
  component: Team,
});

function Team() {
  const { tab, ...rest } = Route.useSearch();
  const search = tab === "done" ? rest : { ...rest, tab };
  const navigate = Route.useNavigate();
  return (
    <TeamScreen
      search={search}
      change={(next) =>
        void navigate({ replace: true, search: (previous) => ({ ...previous, ...next }) })
      }
    />
  );
}
