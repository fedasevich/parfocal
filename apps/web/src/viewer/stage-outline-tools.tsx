import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Hint } from "@parfocal/ui/components/zone";
import { type ReactNode, useRef } from "react";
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

export function OutlineFinish({ hint, children }: { hint?: ReactNode; children: ReactNode }) {
  return (
    <div
      data-slot="outline-finish"
      className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-line pt-3"
    >
      {hint ? <Hint className="min-w-36 flex-1 text-caption">{hint}</Hint> : null}
      <div className="flex shrink-0 gap-2">{children}</div>
    </div>
  );
}

const actionRow = "flex flex-wrap gap-2";

export function OutlineToolButtons({
  work,
  crossing,
  drawn = false,
  size = "md",
  tool = "handles",
  hint,
  extra,
  onWork,
  onCommit,
  onDiscard,
}: Work & {
  work: OutlineWork | null;
  crossing: boolean;
  drawn?: boolean;
  size?: "xs" | "md";
  tool?: "handles" | "brush";
  hint?: ReactNode;
  extra?: ReactNode;
}) {
  const { t } = useLingui();
  const sketch = work?.sketch ?? null;
  const outline = work?.outline ?? null;
  const history = (canUndo: boolean, canRedo: boolean, undo: () => void, redo: () => void) => (
    <>
      <Button size={size} disabled={!canUndo} onClick={undo}>
        <Icon name="undo" />
        <Trans>Undo</Trans>
      </Button>
      <Button size={size} disabled={!canRedo} onClick={redo}>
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
        className="m-0 grid min-w-0 gap-3 border-0 p-0"
      >
        <div className={actionRow}>
          {history(
            sketch.cursor > 0,
            sketch.cursor < sketch.steps.length - 1,
            () => onWork({ ...work, sketch: undoSketch(sketch) }),
            () => onWork({ ...work, sketch: redoSketch(sketch) }),
          )}
        </div>
        <OutlineFinish hint={hint}>
          <Button
            size={size}
            onClick={() => (sketch.alone ? onDiscard() : onWork({ ...work, sketch: null }))}
          >
            <Trans>Cancel drawing</Trans>
          </Button>
          <Button
            size={size}
            variant="primary"
            disabled={points.length < minimumVertices}
            onClick={finish}
          >
            <Icon name="check" />
            <Trans>Finish outline</Trans>
          </Button>
        </OutlineFinish>
      </fieldset>
    );
  }
  const change = (next: (draft: OutlineDraft) => OutlineDraft) => () => {
    if (outline !== null) onWork({ outline: next(outline), sketch: null });
  };
  const removable = outline !== null && canRemoveOutlinePoint(outline);
  return (
    <fieldset
      aria-label={t`Outline tools`}
      data-testid="outline-tools"
      data-mode="edit"
      className="m-0 grid min-w-0 gap-3 border-0 p-0"
    >
      <div className={actionRow}>
        {history(
          outline !== null && canUndoOutline(outline),
          outline !== null && canRedoOutline(outline),
          change(undoOutline),
          change(redoOutline),
        )}
        {tool === "handles" ? (
          <Button
            size={size}
            disabled={!removable}
            title={
              removable
                ? t`Remove the selected point, or press Backspace`
                : outline !== null && outline.selected !== null
                  ? t`An outline needs at least three points`
                  : t`Select a point on the outline first`
            }
            onClick={change((draft) => removeOutlinePoint(draft))}
          >
            <Icon name="minus-circle" />
            <Trans>Remove point</Trans>
          </Button>
        ) : null}
        {outline !== null && outline.original.length < minimumVertices ? null : (
          <Button
            size={size}
            disabled={outline === null || outlineIsOriginal(outline)}
            onClick={change(resetOutline)}
          >
            <Icon name="retry" className="-scale-x-100" />
            {drawn ? (
              <Trans>Reset to the drawn outline</Trans>
            ) : (
              <Trans>Reset to the AI outline</Trans>
            )}
          </Button>
        )}
        {tool === "handles" ? (
          <Button
            size={size}
            disabled={outline === null}
            onClick={() => {
              if (outline !== null) onWork({ outline, sketch: startSketch(false) });
            }}
          >
            <Icon name="pen" />
            <Trans>Draw from scratch</Trans>
          </Button>
        ) : null}
        {extra}
      </div>
      <OutlineFinish hint={hint}>
        <Button size={size} onClick={onDiscard}>
          <Trans>Cancel</Trans>
        </Button>
        <Button size={size} variant="primary" disabled={crossing} onClick={onCommit}>
          <Icon name="check" />
          <Trans>Done</Trans>
        </Button>
      </OutlineFinish>
    </fieldset>
  );
}
