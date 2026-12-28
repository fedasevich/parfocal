import type { SmartServicesContext } from "../aiseg/smart-services.ts";
import type { ViewerModule } from "./magnification-control.tsx";
import type { OpenFailure } from "./open-failure.ts";
import type { PictureSource } from "./picture-source.ts";
import type { EngineRouteId } from "./route-picker.ts";
import type { StageSession } from "./stage-inspector.tsx";
import type { ViewerEngine, VivRoute } from "./viewer-engine.ts";

export type Phase =
  | { readonly state: "loading" }
  | { readonly state: "ready"; readonly fittedMs: number }
  | { readonly state: "failed"; readonly failure: OpenFailure };

export type Session = {
  readonly engine: ViewerEngine;
  readonly module: ViewerModule;
  readonly overview: StageSession["overview"];
  readonly open: SmartServicesContext["open"];
  readonly route: VivRoute | null;
  readonly shownRoute: EngineRouteId;
  readonly live: PictureSource["live"];
};

export const sessionOf = (
  viewport: ReturnType<ViewerModule["mountSlideViewport"]>,
  module: ViewerModule,
  open: Session["open"],
): Session => ({
  engine: viewport.engine,
  module,
  overview: viewport.overview,
  open,
  route: viewport.route(),
  shownRoute: viewport.shownRoute(),
  live: viewport.liveRoute,
});
