import { Suspense } from "react";
import { lazyPart } from "../shell/lazy-part.ts";
import type { VivRoute } from "./viewer-engine.ts";

const SlideChannels = lazyPart(async () => ({
  default: (await import("./slide-channels-zone.tsx")).SlideChannels,
}));

export function StageChannels({ route, slideId }: { route: VivRoute | null; slideId: string }) {
  const levels = route?.channels() ?? null;
  if (route === null || levels === null) return null;
  return (
    <Suspense fallback={null}>
      <SlideChannels key={slideId} route={route} levels={levels} slideId={slideId} />
    </Suspense>
  );
}
