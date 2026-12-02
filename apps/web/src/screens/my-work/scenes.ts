import type { SlideFilterValues } from "./slide-filters.ts";

export type MyWorkTab = "review" | "all";

export type MyWorkScene = "review" | "preview" | "anna" | "all" | "allpreview";

export type MyWorkState = {
  tab: MyWorkTab;
  sel: string | undefined;
  q: string;
  filters: SlideFilterValues;
  scene: MyWorkScene | undefined;
};

const sceneTabs: Record<MyWorkScene, MyWorkTab> = {
  review: "review",
  preview: "review",
  anna: "review",
  all: "all",
  allpreview: "all",
};

export const tabOf = (
  tab: MyWorkTab | "assigned" | undefined,
  scene: MyWorkScene | undefined,
): MyWorkTab => (tab === "assigned" ? "review" : (tab ?? (scene ? sceneTabs[scene] : "review")));
