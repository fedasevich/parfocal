import type { RiskCounts } from "./spec-risks-scan.ts";

export const stillRisky: Record<string, RiskCounts> = {
  "add-missed.spec.ts": {
    readOnce: 2,
  },
  "admin-templates.spec.ts": {
    readOnce: 1,
  },
  "annotate-quick-edits.spec.ts": {
    heldAnswer: 1,
    waitThenCheck: 1,
  },
  "annotate-run.spec.ts": {
    waitThenCheck: 1,
  },
  "annotate-split-merge.spec.ts": {
    waitThenCheck: 1,
  },
  "annotate-task-dataset.spec.ts": {
    readOnce: 2,
    waitThenCheck: 1,
  },
  "annotate-task-export.spec.ts": {
    readOnce: 2,
  },
  "annotate-task.spec.ts": {
    waitThenCheck: 1,
  },
  "area-nav-live.spec.ts": {
    waitThenCheck: 1,
  },
  "autosave.spec.ts": {
    waitThenCheck: 1,
  },
  "cell-hover-card.spec.ts": {
    waitThenCheck: 1,
  },
  "cell-review-minimap.spec.ts": {
    waitThenCheck: 3,
  },
  "comment-mention-reach.spec.ts": {
    readOnce: 1,
  },
  "compare-engine.spec.ts": {
    waitThenCheck: 1,
  },
  "compare-viewer-faults.spec.ts": {
    waitThenCheck: 1,
  },
  "dataset-page.spec.ts": {
    readOnce: 3,
  },
  "decision-notes.spec.ts": {
    readOnce: 1,
  },
  "developer-drawer.spec.ts": {
    readOnce: 4,
  },
  "disagreement-big-view.spec.ts": {
    readOnce: 2,
    waitThenCheck: 1,
  },
  "disagreements.spec.ts": {
    readOnce: 4,
  },
  "display-tab-one-scroll.spec.ts": {
    readOnce: 1,
  },
  "drawing-quick-input.spec.ts": {
    readOnce: 3,
  },
  "evaluation-versions.spec.ts": {
    readOnce: 1,
  },
  "follow-view.spec.ts": {
    waitThenCheck: 2,
  },
  "guided-cell-disagree-reasons.spec.ts": {
    readOnce: 2,
  },
  "guided-drawn-review.spec.ts": {
    readOnce: 1,
  },
  "guided-start-object.spec.ts": {
    waitThenCheck: 1,
  },
  "help-tour.spec.ts": {
    readOnce: 1,
  },
  "hints-once.spec.ts": {
    waitThenCheck: 1,
  },
  "jobs-tray-follows.spec.ts": {
    waitThenCheck: 1,
  },
  "layers-faults.spec.ts": {
    readOnce: 2,
  },
  "marker-tools.spec.ts": {
    waitThenCheck: 1,
    readOnce: 1,
  },
  "minimap-drag-pan.spec.ts": {
    waitThenCheck: 1,
  },
  "minimap-held-corner.spec.ts": {
    readOnce: 2,
  },
  "new-task.spec.ts": {
    readOnce: 2,
  },
  "next-slide-state.spec.ts": {
    waitThenCheck: 1,
  },
  "outline-copy.spec.ts": {
    readOnce: 5,
  },
  "pdf-preview.spec.ts": {
    readOnce: 1,
  },
  "quiet-calls.spec.ts": {
    waitThenCheck: 2,
  },
  "review-edit-entry.spec.ts": {
    readOnce: 2,
  },
  "review-object-keys.spec.ts": {
    readOnce: 1,
  },
  "review-outline-draft.spec.ts": {
    waitThenCheck: 1,
    readOnce: 1,
  },
  "review-popovers.spec.ts": {
    readOnce: 1,
  },
  "review-split-merge.spec.ts": {
    waitThenCheck: 1,
  },
  "run-stream.spec.ts": {
    readOnce: 1,
    waitThenCheck: 2,
  },
  "select.spec.ts": {
    readOnce: 1,
  },
  "settings.spec.ts": {
    readOnce: 2,
  },
  "shared-cursor.spec.ts": {
    waitThenCheck: 1,
  },
  "signature-sign-in.spec.ts": {
    readOnce: 1,
  },
  "smart-hover.spec.ts": {
    waitThenCheck: 1,
  },
  "stage-cells-grid.spec.ts": {
    readOnce: 7,
  },
  "stage-results-faults.spec.ts": {
    waitThenCheck: 1,
  },
  "stage-wheel-pinch.spec.ts": {
    waitThenCheck: 1,
  },
  "still-engine-any-slide.spec.ts": {
    readOnce: 1,
  },
  "study-add-scans.spec.ts": {
    waitThenCheck: 1,
  },
  "study-change-type.spec.ts": {
    waitThenCheck: 1,
  },
  "study-mode.spec.ts": {
    waitThenCheck: 1,
  },
  "study-results.spec.ts": {
    readOnce: 1,
  },
  "study-round5-walk.ts": {
    waitThenCheck: 1,
  },
  "submit-keeps-viewer.spec.ts": {
    waitThenCheck: 1,
  },
  "survey-timing.spec.ts": {
    waitThenCheck: 3,
  },
  "task-description.spec.ts": {
    readOnce: 2,
  },
  "task-outputs.spec.ts": {
    readOnce: 2,
  },
  "team-live.spec.ts": {
    readOnce: 2,
  },
  "touch-targets.spec.ts": {
    waitThenCheck: 1,
  },
  "upload-resume.spec.ts": {
    waitThenCheck: 1,
  },
  "view-transitions.spec.ts": {
    readOnce: 2,
  },
  "viewer-frame-parts.spec.ts": {
    readOnce: 1,
  },
  "viewer-last-files.spec.ts": {
    waitThenCheck: 1,
  },
  "workspace-switcher.spec.ts": {
    readOnce: 1,
  },
  "workspaces.spec.ts": {
    readOnce: 2,
  },
  "zoom-to-selection.spec.ts": {
    waitThenCheck: 1,
  },
};
