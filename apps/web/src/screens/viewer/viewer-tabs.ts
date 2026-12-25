export const viewerTabs = ["objects", "display", "comments"] as const;

export type ViewerTab = (typeof viewerTabs)[number];
