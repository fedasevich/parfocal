import { createFileRoute } from "@tanstack/react-router";
import { PopoutScreen } from "../popout/popout-screen.tsx";
import { popoutSearch } from "../search/route-searches.ts";
import { slideRedirect } from "../viewer/old-slide-address.ts";

export const Route = createFileRoute("/popout")({
  validateSearch: popoutSearch,
  beforeLoad: ({ search }) => {
    const { kind, project, slide, task, tab, object } = search;
    if (kind !== "inspector" || project === undefined || slide === undefined) return;
    throw slideRedirect({ projectId: project, slideId: slide }, { task, tab, object }, {});
  },
  component: PopoutRoute,
});

function PopoutRoute() {
  const { slide } = Route.useSearch();
  return <PopoutScreen slideId={slide} />;
}
