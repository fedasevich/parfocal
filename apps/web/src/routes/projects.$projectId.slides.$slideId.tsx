import { createFileRoute } from "@tanstack/react-router";
import { GuidedGate } from "../screens/review/guided-gate.tsx";
import { viewerTabs } from "../screens/viewer/viewer-tabs.ts";
import { type SlideSearch, slideSearch } from "../search/route-searches.ts";
import { unknownValuesOf } from "../search/unknown-values.ts";
import { slideEntered } from "../session/ask-ahead.ts";
import { slidePath } from "../shell/slide-link.ts";
import { EngineViewer } from "../viewer/engine-viewer.tsx";
import { openSlideEarly } from "../viewer/load-engine.ts";
import { NarrowScreenGate } from "../viewer/narrow-screen-gate.tsx";
import { isOldViewerScene, placeOfViewerScene } from "../viewer/old-scenes.ts";
import { slideRedirect } from "../viewer/old-slide-address.ts";
import { SlideAddressCheck } from "../viewer/slide-address-check.tsx";
import { SlideStepsContext, useSlideSteps } from "../viewer/slide-steps.ts";
import type { StageStart } from "../viewer/stage-start.tsx";
import { TaskSlideCheck } from "../viewer/task-slide-check.tsx";
import { layoutOfOldAddress } from "../viewer/viewer-layout.ts";
import { modeOfWorkspace, viewerModes } from "../viewer/viewer-mode.ts";

export const Route = createFileRoute("/projects/$projectId/slides/$slideId")({
  validateSearch: slideSearch,
  beforeLoad: ({ params, search, location }) => {
    const unknown = unknownValuesOf(location.searchStr, { mode: viewerModes, tab: viewerTabs });
    if (unknown.length > 0) {
      throw slideRedirect(
        params,
        { ...search },
        Object.fromEntries(unknown.map((key) => [key, undefined])),
      );
    }
    const oldScene = (location.search as Record<string, unknown>)["scene"];
    if (isOldViewerScene(oldScene)) {
      throw slideRedirect(params, location.search, {
        ...placeOfViewerScene(oldScene),
        ...givenOf(search),
        scene: undefined,
      });
    }
    const oldLayout = layoutOfOldAddress(location.search);
    if (search.workspace === undefined && oldLayout === null) return;
    throw slideRedirect(params, location.search, {
      ...oldLayout,
      workspace: undefined,
      mode:
        search.workspace === undefined
          ? search.mode
          : (search.mode ?? modeOfWorkspace(search.workspace, search.task !== undefined)),
    });
  },
  loader: ({ params, cause, location }) => {
    openSlideEarly(params.slideId, cause);
    if (cause !== "enter") return;
    const { task, mode } = location.search as SlideSearch;
    slideEntered({ projectId: params.projectId, slideId: params.slideId, taskId: task, mode });
  },
  component: SlideView,
});

const givenOf = ({ object, tab, layout, mode }: SlideSearch) =>
  Object.fromEntries(
    Object.entries({ object, tab, layout, mode }).filter(([, value]) => value !== undefined),
  );

function SlideView() {
  const { projectId, slideId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (change: Partial<SlideSearch>) =>
    void navigate({ search: (previous) => ({ ...previous, ...change }), replace: true });
  const openSlide = (next: string) =>
    void navigate({
      to: slidePath,
      params: { projectId, slideId: next },
      search: {
        task: search.task,
        mode: search.mode,
        tab: search.tab,
        layout: search.layout === "focus" ? "focus" : undefined,
      },
    });
  const steps = useSlideSteps(slideId, openSlide);
  const viewer = (
    <EngineViewer
      projectId={projectId}
      slideId={slideId}
      task={search.task}
      mode={search.mode}
      tab={search.tab}
      object={search.object}
      start={startOf(search)}
      tool={search.tool}
      layout={search.layout}
      withSlideId={search.with}
      setId={search.set}
      withSetId={search.withSet}
      onLayout={(change) => {
        const sets =
          change.sets === undefined
            ? change.withSlideId === search.with
              ? {}
              : { withSet: undefined }
            : { set: change.sets.setId, withSet: change.sets.withSetId };
        const next = { layout: change.layout, with: change.withSlideId };
        if (change.slideId === undefined || change.slideId === slideId)
          onSearch({ ...next, ...sets });
        else
          void navigate({
            to: slidePath,
            params: { projectId, slideId: change.slideId },
            search: (previous) => ({
              ...previous,
              ...next,
              set: change.sets?.setId,
              withSet: change.sets?.withSetId,
            }),
          });
      }}
      onOpenSlide={openSlide}
      onMode={(mode, object) => onSearch({ mode, object: object ?? search.object })}
      onModeCorrect={(mode) => onSearch({ mode })}
      onTab={(tab) => onSearch({ tab })}
    />
  );
  return (
    <SlideStepsContext value={steps}>
      <SlideAddressCheck projectId={projectId} slideId={slideId} search={search}>
        <TaskSlideCheck
          projectId={projectId}
          taskId={search.task}
          slideId={slideId}
          comparedSlideId={search.layout === "compare" ? search.with : undefined}
        >
          {search.task === undefined ? (
            viewer
          ) : (
            <NarrowScreenGate>
              {search.mode !== "guided" ? (
                viewer
              ) : (
                <GuidedGate taskId={search.task} slideId={slideId}>
                  {() => viewer}
                </GuidedGate>
              )}
            </NarrowScreenGate>
          )}
        </TaskSlideCheck>
      </SlideAddressCheck>
    </SlideStepsContext>
  );
}

function startOf(search: SlideSearch): StageStart | undefined {
  if (search.x === undefined || search.y === undefined) return undefined;
  return { x: search.x, y: search.y, scale: search.z ?? 1 };
}
