import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { useMatches } from "@tanstack/react-router";
import { Suspense, useEffect } from "react";
import { createPortal } from "react-dom";
import { useShortTour } from "../app-tour/use-short-tour.ts";
import { lazyPart } from "../shell/lazy-part.ts";
import { offerShows, tourFinished } from "./tour-progress.ts";
import { setTourOfferShown, useHelpOpen, useTouring, useTourOfferSlot } from "./tour-state.ts";
import { useSavedTour } from "./use-saved-tour.ts";

const HelpDialog = lazyPart(async () => ({
  default: (await import("./help-dialog.tsx")).HelpDialog,
}));

function TourOffer() {
  const onHome = useMatches({ select: (matches) => matches.at(-1)?.routeId === "/" });
  return onHome ? <TourOfferCard /> : null;
}

function TourOfferCard() {
  const { t } = useLingui();

  const saved = useSavedTour();
  const { start, starting } = useShortTour();
  const slot = useTourOfferSlot();
  const shows = saved.loaded && offerShows(saved.progress) && slot !== null;
  useEffect(() => {
    setTourOfferShown(shows);
    return () => setTourOfferShown(false);
  }, [shows]);
  if (!shows || slot === null) return null;
  return createPortal(
    <section
      aria-label={t`Tour offer`}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-zone border border-line bg-surf-panel p-3"
    >
      <p className="font-medium text-fg">
        <Trans>New here?</Trans>
      </p>
      <p className="flex-1 text-body-sm text-fg-dim">
        <Trans>A short tour opens the pages you use and rings the control to press on each.</Trans>
      </p>
      <div className="flex gap-2">
        <Button size="xs" variant="ghost" onClick={() => saved.saveProgress(tourFinished)}>
          <Trans>Not now</Trans>
        </Button>
        <Button size="xs" busy={starting} onClick={() => void start(0)}>
          <Trans>Take the tour</Trans>
        </Button>
      </div>
    </section>,
    slot,
  );
}

export default function HelpHost() {
  const touring = useTouring();
  const helpOpen = useHelpOpen();
  return (
    <>
      {touring ? null : <TourOffer />}
      {helpOpen ? (
        <Suspense fallback={null}>
          <HelpDialog />
        </Suspense>
      ) : null}
    </>
  );
}
