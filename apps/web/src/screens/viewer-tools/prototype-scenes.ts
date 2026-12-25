import { linkOptions } from "@tanstack/react-router";
import { slideLink } from "../../flow-map/targets.ts";
import type { SceneOf } from "../scenes.ts";

const annotateScenes: { scene: SceneOf<"annotate">; label: string; note: string }[] = [
  { scene: "auto", label: "Auto region", note: "46 proposals in area 2, Accept or Discard" },
  { scene: "models", label: "Choosing a model", note: "Best, Good and Fast for outlining nuclei" },
];

export function toolPrototypeLinks(projectId: string, taskId: string, slideId: string) {
  const ids = { researchProject: projectId, task: taskId, slide: slideId };
  return [
    {
      key: "measure",
      label: "Measuring",
      note: "The ruler is on and adds M1 to the Objects tab",
      link: slideLink(ids, { tool: "ruler" }),
    },
    ...annotateScenes.map(({ scene, label, note }) => ({
      key: `annotate-${scene}`,
      label: `Annotate workspace · ${label}`,
      note,
      link: linkOptions({
        to: "/projects/$projectId/slides/$slideId/annotate",
        params: { projectId, slideId },
        search: { task: taskId, scene },
      }),
    })),
    {
      key: "compare",
      label: "Compare slides",
      note: "The slide on the left with the right side's slide list open",
      link: slideLink(ids, { layout: "compare" }),
    },
    {
      key: "focus",
      label: "Focus mode",
      note: "Only the slide, the object card, the minimap and the magnification",
      link: slideLink(ids, { layout: "focus", object: "T5" }),
    },
  ];
}
