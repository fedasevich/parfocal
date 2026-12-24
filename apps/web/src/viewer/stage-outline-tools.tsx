import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { useRef } from "react";
import { closeDraft, minimumVertices } from "../annotations/polygon-draft.ts";
import {
  canRedoOutline,
  canRemoveOutlinePoint,
  canUndoOutline,
  type OutlineDraft,
  outlineIsOriginal,
  outlineRing,
  pushOutline,
  pushSketch,
  redoOutline,
  redoSketch,
  removeOutlinePoint,
  resetOutline,
  ringOfPoints,
  type Sketch,
  selectOutlinePoint,
  sketchPoints,
  startSketch,
  undoOutline,
  undoSketch,
} from "./outline-draft.ts";
import { StageOutlineEditor } from "./stage-outline-editor.tsx";
import { StageRedrawLayer } from "./stage-redraw-layer.tsx";
import type { ViewerEngine } from "./viewer-engine.ts";

export type OutlineWork = {
  readonly outline: OutlineDraft;
  readonly sketch: Sketch | null;
};

type Work = {
  readonly onWork: (work: OutlineWork) => void;
  readonly onCommit: () => void;
  readonly onDiscard: () => void;
};

const landed = (work: OutlineWork, points: ArrayLike<number>): OutlineWork => ({
  outline: pushOutline(work.outline, ringOfPoints(points)),
  sketch: null,
});

export function StageOutlineTools({
  engine,
  stage,
  work,
  onWork,
  onCommit,
  onDiscard,
  onStep,
}: Work & {
  engine: ViewerEngine;
  stage: HTMLElement;
  work: OutlineWork;
  onStep: (delta: 1 | -1) => void;
}) {
  const { outline, sketch } = work;
  const newest = useRef(work);
  newest.current = work;
  const draw = (change: (sketch: Sketch) => Sketch) => {
    const before = newest.current;
    if (before.sketch === null) return;
    newest.current = { ...before, sketch: change(before.sketch) };
    onWork(newest.current);
  };
  if (sketch !== null) {
    return (
      <StageRedrawLayer
        engine={engine}
        stage={stage}
        draft={sketchPoints(sketch)}
        onDraft={(draft) => draw((before) => pushSketch(before, draft))}
        onUndo={() => draw(undoSketch)}
        onRedo={() => draw(redoSketch)}
        onClose={(points) => onWork(landed(work, points))}
        onCancel={() => (sketch.alone ? onDiscard() : onWork({ outline, sketch: null }))}
      />
    );
  }
  const changeTo = (next: OutlineDraft) => onWork({ outline: next, sketch: null });
  return (
    <StageOutlineEditor
      key={`${outline.object}:outline`}
      engine={engine}
      stage={stage}
      object={outline.object}
      ring={outlineRing(outline)}
      original={outline.original}
      selected={outline.selected}
      onSelect={(index) => changeTo(selectOutlinePoint(outline, index))}
      onRemove={(index) => changeTo(removeOutlinePoint(outline, index))}
      onChange={(ring) => changeTo(pushOutline(outline, ring))}
      onUndo={() => changeTo(undoOutline(outline))}
      onRedo={() => changeTo(redoOutline(outline))}
      onCommit={onCommit}
      onDiscard={onDiscard}
      onStep={onStep}
    />
  );
}

export function OutlineToolButtons({
  work,
  crossing,
  drawn = false,
  size = "sm",
  onWork,
  onCommit,
  onDiscard,
}: Work & {
  work: OutlineWork | null;
  crossing: boolean;
  drawn?: boolean;
  size?: "xs" | "sm";
}) {
  const { t } = useLingui();
  const sketch = work?.sketch ?? null;
  const outline = work?.outline ?? null;
  const history = (canUndo: boolean, canRedo: boolean, undo: () => void, redo: () => void) => (
    <>
      <Button size={size} variant="ghost" disabled={!canUndo} onClick={undo}>
        <Icon name="undo" />
        <Trans>Undo</Trans>
      </Button>
      <Button size={size} variant="ghost" disabled={!canRedo} onClick={redo}>
        <Icon name="undo" className="-scale-x-100" />
        <Trans>Redo</Trans>
      </Button>
    </>
  );
  if (work !== null && sketch !== null) {
    const points = sketchPoints(sketch);
    const finish = () => {
      const closed = closeDraft(points);
      if (closed.kind === "closed") onWork(landed(work, closed.points));
    };
    return (
      <fieldset
        aria-label={t`Drawing tools`}
        data-testid="outline-tools"
        data-mode="draw"
        className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0"
      >
        {history(
          sketch.cursor > 0,
          sketch.cursor < sketch.steps.length - 1,
          () => onWork({ ...work, sketch: undoSketch(sketch) }),
          () => onWork({ ...work, sketch: redoSketch(sketch) }),
        )}
        <Button
          size={size}
          variant="primary"
          disabled={points.length < minimumVertices}
          onClick={finish}
        >
          <Trans>Finish outline</Trans>
        </Button>
        <Button
          size={size}
          variant="ghost"
          onClick={() => (sketch.alone ? onDiscard() : onWork({ ...work, sketch: null }))}
        >
          <Trans>Cancel drawing</Trans>
        </Button>
      </fieldset>
    );
  }
  const change = (next: (draft: OutlineDraft) => OutlineDraft) => () => {
    if (outline !== null) onWork({ outline: next(outline), sketch: null });
  };
  return (
    <fieldset
      aria-label={t`Outline tools`}
      data-testid="outline-tools"
      data-mode="edit"
      className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0"
    >
      {history(
        outline !== null && canUndoOutline(outline),
        outline !== null && canRedoOutline(outline),
        change(undoOutline),
        change(redoOutline),
      )}
      <Button
        size={size}
        variant="ghost"
        disabled={outline === null || !canRemoveOutlinePoint(outline)}
        onClick={change((draft) => removeOutlinePoint(draft))}
      >
        <Trans>Remove point</Trans>
      </Button>
      {outline !== null && outline.original.length < minimumVertices ? null : (
        <Button
          size={size}
          variant="ghost"
          disabled={outline === null || outlineIsOriginal(outline)}
          onClick={change(resetOutline)}
        >
          {drawn ? (
            <Trans>Reset to the drawn outline</Trans>
          ) : (
            <Trans>Reset to the AI outline</Trans>
          )}
        </Button>
      )}
      <Button
        size={size}
        variant="ghost"
        disabled={outline === null}
        onClick={() => {
          if (outline !== null) onWork({ outline, sketch: startSketch(false) });
        }}
      >
        <Trans>Draw from scratch</Trans>
      </Button>
      <Button size={size} variant="primary" disabled={crossing} onClick={onCommit}>
        <Trans>Done</Trans>
      </Button>
      <Button size={size} variant="ghost" onClick={onDiscard}>
        <Trans>Cancel</Trans>
      </Button>
    </fieldset>
  );
}
