import { Trans, useLingui } from "@lingui/react/macro";
import { MapViewport, SmartMinimap } from "@parfocal/ui/components/smart-minimap";
import type { MapRect } from "@parfocal/ui/lib/minimap-box";
import { overviewSize } from "../screens/review/slide-geometry.ts";
import { slideThumbUrl } from "../screens/slide-thumb-url.ts";
import { type SlideExtent, usePopoutState } from "./popout-channel.ts";

function overviewImageOf(slideId: string, extent: SlideExtent | null) {
  const [width, height] = extent ?? [overviewSize.width, overviewSize.height];
  return { src: slideThumbUrl(slideId), width, height };
}

function slideExtentOf(extent: SlideExtent | null): MapRect {
  const [width, height] = extent ?? [overviewSize.width, overviewSize.height];
  return [0, 0, width, height];
}

export function PopoutScreen({ slideId }: { slideId: string | undefined }) {
  const { t } = useLingui();
  const { viewport, magnification, extent, moveTo } = usePopoutState();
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
      {viewport === null || slideId === undefined ? null : (
        <>
          <p className="mt-2 text-body" data-testid="popout-readout">
            {t`${magnification.toFixed(1)}× at ${Math.round(viewport[0])}, ${Math.round(viewport[1])}`}
          </p>
          <SmartMinimap
            size="full"
            image={overviewImageOf(slideId, extent)}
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
