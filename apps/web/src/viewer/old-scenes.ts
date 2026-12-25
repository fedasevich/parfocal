import type { SceneOf } from "../screens/scenes.ts";
import type { ViewerTab } from "../screens/viewer/viewer-tabs.ts";
import type { ViewerLayout } from "./viewer-layout.ts";
import type { ViewerMode } from "./viewer-mode.ts";

export type LivePlace = {
  readonly mode?: ViewerMode;
  readonly object?: string;
  readonly tab?: ViewerTab;
  readonly layout?: ViewerLayout;
  readonly tool?: "ruler";
  readonly issue?:
    | "slidefail"
    | "noresults"
    | "withdrawn"
    | "running"
    | "signedoff"
    | "submitfail"
    | "connlost";
};

const aCell = "T2·C204";

const guidedPlaces: Record<SceneOf<"guided">, LivePlace> = {
  first: {},
  region: { object: "T5" },
  disagree: { object: "T5" },
  note: { object: "T2" },
  comments: { object: "T2", tab: "comments" },
  mention: { object: "T2", tab: "comments" },
  grid: { object: aCell },
  cellrest: { mode: "cells" },
  cellwhole: { mode: "cells" },
  certainty: { object: "T5" },
  yesno: { object: "T5" },
  blind: { object: "T5" },
  display: { tab: "display" },
  locked: { tab: "display" },
  preset: { tab: "display" },
  done: {},
  skipped: {},
  required: {},
  submitfail: { issue: "submitfail" },
  connlost: { object: "T5", issue: "connlost" },
  slidefail: { issue: "slidefail" },
  noresults: { issue: "noresults" },
  withdrawn: { issue: "withdrawn" },
  signedoff: { issue: "signedoff" },
};

const viewerPlaces: Record<
  SceneOf<"viewer"> | SceneOf<"layers"> | SceneOf<"navigator">,
  LivePlace
> = {
  objects: {},
  open: {},
  grid: { mode: "cells" },
  running: { issue: "running" },
  loading: {},
  unloaded: {},
  submitfail: { issue: "submitfail" },
  connlost: { object: "T5", issue: "connlost" },
  slidefail: { issue: "slidefail" },
  noresults: { issue: "noresults" },
  withdrawn: { issue: "withdrawn" },
  signedoff: { issue: "signedoff" },
  slow: {},
  remoteoff: {},
  panel: { tab: "display" },
  heat: { tab: "display" },
  density: { tab: "display" },
  confidence: { tab: "display" },
  diff: { tab: "display" },
  models: { layout: "compare" },
  readers: { tab: "display" },
  swipe: { layout: "compare" },
  sidebyside: { layout: "compare" },
  table: {},
  display: { tab: "display" },
  locked: { tab: "display" },
  preset: { tab: "display" },
  overview: {},
  reading: { object: "T5" },
  avoid: { object: "T5", tool: "ruler" },
  travel: { object: "T5" },
  cells: { object: aCell },
  focus: { layout: "focus", object: aCell },
  pointer: { object: "T5" },
};

const placeIn = (places: Record<string, LivePlace>, scene: unknown): LivePlace =>
  typeof scene === "string" && Object.hasOwn(places, scene) ? (places[scene] ?? {}) : {};

export const isOldViewerScene = (scene: unknown): boolean =>
  typeof scene === "string" && Object.hasOwn(viewerPlaces, scene);

export const placeOfGuidedScene = (scene: unknown): LivePlace => ({
  mode: "guided",
  ...placeIn(guidedPlaces, scene),
});

export const placeOfViewerScene = (scene: unknown): LivePlace => placeIn(viewerPlaces, scene);
