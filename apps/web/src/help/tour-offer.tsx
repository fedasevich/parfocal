import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { useEffect } from "react";
import { useShortTour } from "../app-tour/use-short-tour.ts";
import { offerShows, tourFinished } from "./tour-progress.ts";
import { setTourOfferShown, useTouring } from "./tour-state.ts";
import { useSavedTour } from "./use-saved-tour.ts";

export function TourOffer() {
  const { t } = useLingui();

  const saved = useSavedTour();
  const { start, starting } = useShortTour();
  const touring = useTouring();
  const shows = !touring && saved.loaded && offerShows(saved.progress);
  useEffect(() => {
    setTourOfferShown(shows);
    return () => setTourOfferShown(false);
  }, [shows]);
  if (!shows) return null;
  return (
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
    </section>
  );
}
