import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { NewTaskScreen } from "../screens/new-task/new-task-screen.tsx";
import { taskPrefillOf } from "../screens/new-task/prefill.ts";
import { newTaskSearch } from "../search/route-searches.ts";

export const Route = createFileRoute("/projects/$projectId/tasks/new")({
  validateSearch: newTaskSearch,
  component: NewReviewTask,
});

function NewReviewTask() {
  const params = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const prefill = useMemo(
    () =>
      taskPrefillOf({
        slide: search.slide,
        slides: search.slides,
        resultSet: search.resultSet,
        kind: search.kind,
      }),
    [search.slide, search.slides, search.resultSet, search.kind],
  );
  const onPrefilled = useCallback(
    () =>
      void navigate({
        search: (previous) => ({
          ...previous,
          slide: undefined,
          slides: undefined,
          resultSet: undefined,
          kind: undefined,
        }),
        replace: true,
      }),
    [navigate],
  );
  const onCopied = useCallback(
    () =>
      void navigate({
        search: (previous) => ({ ...previous, copy: undefined }),
        replace: true,
      }),
    [navigate],
  );
  return (
    <NewTaskScreen
      projectId={params.projectId}
      scene={search.scene ?? "slides"}
      step={search.step}
      modal={search.modal}
      keep={search.scene === undefined}
      sentTask={search.task}
      prefill={prefill}
      copyOf={search.copy}
      onCopied={onCopied}
      onPrefilled={onPrefilled}
      onNavigate={(to) =>
        void navigate({
          search: (previous) => ({
            ...previous,
            step: to.step,
            modal: to.modal,
            ...("task" in to ? { task: to.task } : {}),
          }),
          replace: to.step === search.step,
        })
      }
    />
  );
}
