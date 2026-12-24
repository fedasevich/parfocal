import type { TagCounts } from "./raw-tags-scan.ts";

export const drawnByHand: Record<string, readonly [TagCounts, string]> = {
  "annotations/comment-anchors.tsx": [{ button: 1 }, "comment pin on the slide"],
  "annotations/count-panel.tsx": [{ button: 1 }, "count row that filters"],
  "annotations/layers-tree.tsx": [
    { button: 2, input: 1 },
    "virtual tree rows and the native colour picker",
  ],
  "annotations/pin-layer.tsx": [{ button: 1 }, "comment pin on the slide"],
  "annotations/text-layer.tsx": [{ input: 1 }, "text typed on the slide"],
  "routes/flow-map.walkthrough.index.tsx": [{ table: 1 }, "prototype walkthrough"],
  "screens/evaluation/report-pages.tsx": [{ table: 3 }, "print sheet at paper point sizes"],
  "screens/home/cards.tsx": [{ button: 1 }, "card body as a button"],
  "screens/home/home-screen.tsx": [{ button: 2 }, "checklist row and figure that are buttons"],
  "screens/hotkeys-spike/hotkeys-spike.tsx": [{ input: 1 }, "developer spike"],
  "screens/input-traces/input-traces.tsx": [{ button: 7, input: 1 }, "developer recording tool"],
  "screens/my-work/task-card.tsx": [{ button: 1 }, "subgrid task row"],
  "screens/onboarding/auth-inputs.tsx": [
    { input: 1 },
    "hidden one time code field over the display boxes",
  ],
  "screens/project/slides-tab.tsx": [{ button: 1 }, "wrapper around the result set chips"],
  "screens/review/inspector-dock.tsx": [{ button: 1 }, "pull tab on the canvas edge"],
  "screens/review/object-card.tsx": [{ button: 1 }, "cell counter pill"],
  "screens/review/redraw-layer.tsx": [{ button: 1 }, "close point drawn on the outline"],
  "screens/review/type-bar.tsx": [{ button: 2 }, "floating bar sized to a cell on the slide"],
  "screens/viewer-tools/measure-canvas.tsx": [{ button: 1 }, "ruler handle on the slide"],
  "screens/settings/shortcuts-section.tsx": [
    { input: 1 },
    "hidden file picker behind a kit button",
  ],
  "screens/upload/file-input.tsx": [{ input: 1 }, "hidden file picker behind a kit button"],
  "screens/worklist-spike/worklist-spike.tsx": [{ table: 1 }, "virtual table benchmark"],
  "viewer/pane-turn.tsx": [{ input: 1 }, "degree field inside the pill over the slide"],
};

export const stillToReplace: Record<string, TagCounts> = {
  "devices/device-legend.tsx": { button: 3 },
  "fake-api/annotate-task/annotate-task-view.tsx": { button: 1 },
  "results/painted-map-layer.tsx": { input: 1 },
  "screens/project/slides-tab.tsx": { button: 1 },
  "study/trace/replay-panel.tsx": { button: 1 },
};
