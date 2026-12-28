import { Trans, useLingui } from "@lingui/react/macro";
import { Loader } from "@parfocal/ui/components/loader";
import { useEffect, useState } from "react";
import type { VivRoute } from "./viewer-engine.ts";

type SeenRoute = Pick<VivRoute, "residentTiles">;

function useSlideSeen(route: SeenRoute | null): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (route === null || seen) return;
    let frame = 0;
    const look = () => {
      if ((route.residentTiles() ?? 0) > 0) setSeen(true);
      else frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [route, seen]);
  return seen;
}

export function StageOpening({ route }: { route: SeenRoute | null }) {
  const { t } = useLingui();
  if (useSlideSeen(route)) return null;
  return (
    <div
      data-testid="stage-loading"
      className="pointer-events-none absolute inset-0 grid place-items-center"
    >
      <div className="flex items-center gap-2.5 rounded-ctl border border-line bg-chrome/90 px-3.5 py-2 text-body-sm text-fg-dim shadow-pop">
        <Loader label={t`Loading the slide`} size="inline" />
        <span aria-hidden="true">
          <Trans>Loading the slide</Trans>
        </span>
      </div>
    </div>
  );
}
