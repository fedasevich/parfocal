import { slideLink } from "../../flow-map/targets.ts";
import { type LivePlace, placeOfViewerScene } from "../../viewer/old-scenes.ts";

const viewerEntries: { key: string; place: LivePlace; label: string; note: string }[] = [
  {
    key: "objects",
    place: {},
    label: "Full viewer · Objects tab",
    note: "A1 with every object in the list",
  },
  {
    key: "running",
    place: placeOfViewerScene("running"),
    label: "Full viewer · AI still running",
    note: "The regions found so far",
  },
  {
    key: "slidefail",
    place: placeOfViewerScene("slidefail"),
    label: "Full viewer · Issue · slide fails to load",
    note: "Tiles missing at high magnification",
  },
  {
    key: "noresults",
    place: placeOfViewerScene("noresults"),
    label: "Full viewer · Issue · no results",
    note: "The slide has nothing to decide",
  },
  {
    key: "withdrawn",
    place: placeOfViewerScene("withdrawn"),
    label: "Full viewer · Issue · the task was withdrawn",
    note: "Back to My work",
  },
  {
    key: "signedoff",
    place: placeOfViewerScene("signedoff"),
    label: "Full viewer · Read-only after sign-off",
    note: "Changes need an amendment",
  },
  {
    key: "open",
    place: { object: "T5" },
    label: "Full viewer, one object · An open region, T5",
    note: "The question in the panel foot",
  },
  {
    key: "decided",
    place: { object: "T2" },
    label: "Full viewer, one object · A decided region, T2",
    note: "The decision in the panel foot",
  },
  {
    key: "display",
    place: placeOfViewerScene("display"),
    label: "Full viewer · Display tab",
    note: "How the objects draw, presets and maps",
  },
];

export function viewerPrototypeLinks(projectId: string, taskId: string, slideId: string) {
  const ids = { researchProject: projectId, task: taskId, slide: slideId };
  return viewerEntries.map(({ key, place, label, note }) => ({
    key: `viewer-${key}`,
    label,
    note,
    link: slideLink(ids, place),
  }));
}
