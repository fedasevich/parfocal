export type InspectorTemplate = "none" | "sentinel-node" | "cell-review";

export type InspectorTabName = "objects" | "display" | "comments";

export type InspectorCounts = Record<InspectorTabName, number>;

export const inspectorTabLabels: Record<InspectorTabName, string> = {
  objects: "Objects",
  display: "Display",
  comments: "Comments",
};

export const inspectorTabOrder: readonly InspectorTabName[] = ["objects", "display", "comments"];

const templateNames: Record<InspectorTemplate, string> = {
  none: "No analysis template",
  "sentinel-node": "Sentinel node staging",
  "cell-review": "Cell review",
};

export const templateName = (template: InspectorTemplate) => templateNames[template];

export type InspectorSources = {
  objects: number;
  resultSets: number;
  threads: readonly { resolved: boolean }[];
};

export function inspectorCounts({
  objects,
  resultSets,
  threads,
}: InspectorSources): InspectorCounts {
  return {
    objects,
    display: resultSets,
    comments: threads.filter((thread) => !thread.resolved).length,
  };
}
