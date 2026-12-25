import { Trans, useLingui } from "@lingui/react/macro";
import { MapViewport, SmartMinimap } from "@parfocal/ui/components/smart-minimap";
import type { MapRect } from "@parfocal/ui/lib/minimap-box";
import { lazy, Suspense } from "react";
import { overviewSize } from "../screens/review/slide-geometry.ts";
import { slideThumbUrl } from "../screens/slide-thumb-url.ts";
import type { ViewerMode } from "../viewer/viewer-mode.ts";
import { type SlideExtent, usePopoutState } from "./popout-channel.ts";

const EngineViewer = lazy(() =>
  import("../viewer/engine-viewer.tsx").then((module) => ({ default: module.EngineViewer })),
);

function overviewImageOf(slideId: string, extent: SlideExtent | null) {
  const [width, height] = extent ?? [overviewSize.width, overviewSize.height];
  return { src: slideThumbUrl(slideId), width, height };
}

function slideExtentOf(extent: SlideExtent | null): MapRect {
  const [width, height] = extent ?? [overviewSize.width, overviewSize.height];
  return [0, 0, width, height];
}

type PopoutSearch = {
  kind?: "minimap" | "inspector" | undefined;
  project?: string | undefined;
  slide?: string | undefined;
  task?: string | undefined;
  mode?: ViewerMode | undefined;
  object?: string | undefined;
};

export function PopoutScreen({
  search,
  onSearch,
}: {
  search: PopoutSearch;
  onSearch: (change: Partial<PopoutSearch>) => void;
}) {
  const { t } = useLingui();
  const { viewport, magnification, extent, moveTo } = usePopoutState();
  if (search.kind === "inspector") {
    if (search.project === undefined || search.slide === undefined) {
      return (
        <main className="p-4 text-body text-fg-dim" data-testid="popout-window">
          <Trans>Open this window from the viewer.</Trans>
        </main>
      );
    }
    return (
      <Suspense fallback={null}>
        <EngineViewer
          key={search.slide}
          projectId={search.project}
          slideId={search.slide}
          task={search.task}
          mode={search.mode}
          object={search.object}
          onOpenSlide={(slide) => onSearch({ slide, object: undefined })}
          onMode={(mode) => onSearch({ mode })}
          panelOnly
        />
      </Suspense>
    );
  }
  return (
    <main className="relative min-h-screen bg-surf-page p-4 text-fg" data-testid="popout-window">
      <h1 className="font-semibold text-title-sm">
        <Trans>Second monitor</Trans>
      </h1>
      <p
        className="text-body text-fg-dim"
        data-testid="popout-status"
        data-following={viewport !== null}
      >
        {viewport === null ? t`Waiting for the main window` : t`Following the main window`}
      </p>
      {viewport === null || search.slide === undefined ? null : (
        <>
          <p className="mt-2 text-body" data-testid="popout-readout">
            {t`${magnification.toFixed(1)}× at ${Math.round(viewport[0])}, ${Math.round(viewport[1])}`}
          </p>
          <SmartMinimap
            size="full"
            image={overviewImageOf(search.slide, extent)}
            extent={slideExtentOf(extent)}
            viewport={viewport}
            title={t`Whole slide`}
            onOpen={() => (window.opener as Window | null)?.focus()}
            onMoveView={(centre) => moveTo([centre[0], centre[1]])}
            style={{ left: 16, top: 120 }}
          >
            <MapViewport rect={viewport} />
          </SmartMinimap>
        </>
      )}
    </main>
  );
}
