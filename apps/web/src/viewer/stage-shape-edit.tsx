import { useLingui } from "@lingui/react/macro";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { useEffect, useMemo, useRef } from "react";
import { type AiCell, boundsOfShape, type PickMode, type Ring } from "../annotations/ai-edit.ts";
import { AiLayer } from "../annotations/ai-layer.tsx";
import { mapOf } from "../annotations/brush.ts";
import { BrushLayer } from "../annotations/brush-layer.tsx";
import { controlOwnsKey } from "../annotations/control-focus.ts";
import { type AnnotationDocument, addShape, createDocument } from "../annotations/document.ts";
import { partsOf, ringsOfGeometry } from "../annotations/split-merge.ts";
import { dropFocus } from "../annotations/stage-pointer.ts";
import type { Whole } from "../annotations/whole-shape.ts";
import { useEscRegistry } from "../keys/esc-owner.tsx";
import { isTyping } from "../keys/registry.ts";
import { EditIcon } from "./edit-icon.tsx";
import { OutlineFinish, OutlineToolButtons, type OutlineWork } from "./stage-outline-tools.tsx";
import type { ViewerEngine } from "./viewer-engine.ts";

export type ShapeTool = "handles" | "brush" | "cut" | "merge";

export const draftsOutline = (tool: ShapeTool | null): boolean =>
  tool === "handles" || tool === "brush";

export type MergeCandidate = {
  readonly object: string;
  readonly ring: Ring;
  readonly whole?: Whole | undefined;
};

export const ringOfOutline = (outline: readonly number[] | null | undefined): Ring => {
  const ring: [number, number][] = [];
  for (let index = 0; outline && index + 1 < outline.length; index += 2) {
    ring.push([outline[index] ?? 0, outline[index + 1] ?? 0]);
  }
  return ring;
};

const sameRing = (left: Ring, right: Ring) =>
  left.length === right.length &&
  right.every(([x, y], index) => left[index]?.[0] === x && left[index]?.[1] === y);

const cellOfRing = (
  object: string,
  classId: string | null,
  ring: Ring,
  edited: boolean,
  whole?: Whole,
) => {
  const bounds = boundsOfShape({ ring, whole });
  return {
    object,
    classId,
    ring,
    whole,
    deleted: false,
    bounds,
    centre: { x: (bounds[0] + bounds[2]) / 2, y: (bounds[1] + bounds[3]) / 2 },
    edited,
    version: null,
    score: null,
    original: { classId: null, ring },
  };
};

const picked = (now: readonly string[], ids: readonly string[], mode: PickMode, keep: string) => {
  if (mode === "replace") return [...new Set([keep, ...ids])];
  const next = new Set(now);
  for (const id of ids) {
    if (id === keep) continue;
    if (mode === "toggle" && next.has(id)) next.delete(id);
    else next.add(id);
  }
  return [...next];
};

export const brushDocument = (ring: Ring): AnnotationDocument =>
  addShape(createDocument(), {
    kind: "brush",
    points: Float32Array.from(ring.flat()),
    ringStarts: Uint32Array.from([0, ring.length]),
    classKey: null,
  }).document;

export function StageShapeEdit({
  engine,
  stage,
  object,
  classId,
  ring,
  edited,
  tool,
  candidates = [],
  merging = [],
  onMerging,
  onSave,
  onSplit,
  onClose,
  onStep,
  onUndo,
  onRedo,
  onCommit,
}: {
  engine: ViewerEngine;
  stage: HTMLElement;
  object: string;
  classId: string | null;
  ring: Ring;
  edited: boolean;
  tool: ShapeTool;
  candidates?: readonly MergeCandidate[];
  merging?: readonly string[];
  onMerging?: (objects: readonly string[]) => void;
  onSave: (ring: Ring) => void;
  onSplit?: (parts: readonly Ring[]) => void;
  onClose: () => void;
  onStep: (delta: 1 | -1) => void;
  onUndo: () => void;
  onRedo: () => void;
  onCommit: () => void;
}) {
  const escRegistry = useEscRegistry();
  const closing = useRef(onClose);
  closing.current = onClose;
  const painting = useRef({ onUndo, onRedo, onCommit });
  painting.current = { onUndo, onRedo, onCommit };
  const own = candidates.find((item) => item.object === object)?.whole;
  const mergeCells = useMemo(
    (): AiCell[] => [
      cellOfRing(object, classId, ring, edited, own),
      ...candidates
        .filter((item) => item.object !== object)
        .map((item) => cellOfRing(item.object, null, item.ring, false, item.whole)),
    ],
    [object, classId, ring, edited, own, candidates],
  );
  const document = useMemo(() => brushDocument(ring), [ring]);
  useEffect(() => {
    if (tool === "handles") return;
    return escRegistry?.add("vertex", { open: () => true, peel: () => closing.current() });
  }, [tool, escRegistry]);
  useEffect(() => {
    if (tool !== "brush") return;
    const key = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.altKey) return;
      const held = event.metaKey || event.ctrlKey;
      const undoing = held && event.key.toLowerCase() === "z";
      const finishing = event.key === "Enter" && !held && !event.shiftKey;
      if (!undoing && (!finishing || controlOwnsKey(event.target, "Enter"))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (finishing) painting.current.onCommit();
      else if (event.shiftKey) painting.current.onRedo();
      else painting.current.onUndo();
    };
    const letGo = () => dropFocus(stage.ownerDocument);
    stage.addEventListener("pointerdown", letGo, true);
    window.addEventListener("keydown", key, true);
    return () => {
      stage.removeEventListener("pointerdown", letGo, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [tool, stage]);
  if (tool === "brush" || tool === "cut") {
    return (
      <BrushLayer
        engine={engine}
        stage={stage}
        active
        cut={tool === "cut"}
        document={document}
        classKey={null}
        colour="var(--accent)"
        onApply={(next) => {
          const shape = mapOf(next, null);
          const parts = shape === null ? [] : partsOf(ringsOfGeometry(shape));
          if (parts.length >= 2 && onSplit !== undefined) {
            onSplit(parts);
            return;
          }
          const kept = parts[0];
          if (tool === "cut" || kept === undefined || sameRing(kept, ring)) return;
          onSave(kept);
        }}
      />
    );
  }
  if (tool === "merge") {
    const chosen = merging.includes(object) ? merging : [object, ...merging];
    return (
      <AiLayer
        engine={engine}
        stage={stage}
        cells={mergeCells}
        checkOf={() => "confirmed"}
        selection={chosen}
        selecting
        locked={false}
        tag={null}
        colourOf={() => "var(--accent)"}
        onPick={(ids, mode) => onMerging?.(picked(chosen, ids, mode, object))}
        onReshape={() => undefined}
        onDelete={() => undefined}
        onStep={onStep}
      />
    );
  }
  return null;
}

export function StageShapeFateBar({
  object,
  line,
  undoLabel,
  onUndo,
}: {
  object: string;
  line: string;
  undoLabel: string;
  onUndo: () => void;
}) {
  const { t } = useLingui();
  return (
    <fieldset
      data-testid="shape-fate-bar"
      aria-label={t`What happened to ${object}`}
      className="m-0 flex min-w-0 flex-col gap-2 rounded-ctl border border-line p-3"
    >
      <p className="m-0 text-body-sm text-fg">{line}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" onClick={onUndo}>
          {undoLabel}
        </Button>
      </div>
    </fieldset>
  );
}

export function StageShapeEditBar({
  object,
  tool,
  edited,
  retyped = false,
  canSplit = false,
  merging = 0,
  crossing = false,
  asking = false,
  work = null,
  drawn = false,
  answered = false,
  onTool,
  onRestore,
  onMerge,
  onDone,
  onWork,
  onCancel,
  onKeepEditing,
  onDiscard,
}: {
  object: string;
  tool: ShapeTool;
  edited: boolean;
  retyped?: boolean;
  canSplit?: boolean;
  merging?: number;
  crossing?: boolean;
  asking?: boolean;
  work?: OutlineWork | null;
  drawn?: boolean;
  answered?: boolean;
  onTool: (tool: ShapeTool) => void;
  onRestore: () => void;
  onMerge?: () => void;
  onDone: () => void;
  onWork: (work: OutlineWork) => void;
  onCancel: () => void;
  onKeepEditing?: () => void;
  onDiscard?: () => void;
}) {
  const { t } = useLingui();
  const drawing = tool === "handles" && work?.sketch != null;
  const help: Record<ShapeTool, string> = {
    handles: t`Drag a point to move it, a small dot to add one, or the inside to move the whole outline. Click a point to select it.`,
    brush: t`Paint to add to ${object}, or hold Shift to erase. The [ and ] keys change the size.`,
    cut: t`Draw a line across ${object} to split it into parts.`,
    merge: t`Click the regions to merge with ${object}, then press Merge regions.`,
  };
  const tools = [
    { value: "handles", label: t`Move points`, icon: <Icon name="poly" /> },
    { value: "brush", label: t`Brush`, icon: <Icon name="brush" /> },
    ...(canSplit
      ? [
          { value: "cut", label: t`Split`, icon: <EditIcon name="split" /> },
          { value: "merge", label: t`Merge`, icon: <EditIcon name="merge" /> },
        ]
      : []),
  ].map(({ value, label, icon }) => ({
    value,
    label: (
      <>
        {icon}
        {label}
      </>
    ),
  }));
  const restore = (
    <Button onClick={onRestore} title={t`Brings back the first outline and type. Saved at once.`}>
      <Icon name="retry" className="-scale-x-100" />
      {t`Undo all changes to ${object}`}
    </Button>
  );
  return (
    <fieldset
      data-testid="shape-edit-bar"
      data-tool={tool}
      aria-label={t`Edit the outline of ${object}`}
      className="sticky top-0 bottom-0 z-20 m-0 grid min-w-0 gap-3 rounded-zone border border-surf-edge bg-chrome p-3.5 shadow-pop"
    >
      {drawing ? null : (
        <SegmentedControl
          fill
          wrap
          size="lg"
          aria-label={t`Tool`}
          options={tools}
          value={tool}
          onValueChange={(next) => onTool(next as ShapeTool)}
          className="[&_[role=radio]]:text-body-sm"
        />
      )}
      <p data-testid="outline-help" className="m-0 text-body-sm text-fg">
        {drawing
          ? t`Click around ${object}, then click the first point, double click or press Enter to close it.`
          : help[tool]}
      </p>
      {tool === "handles" && crossing ? (
        <InlineError data-testid="outline-crossing" role="status">
          {t`Outline crosses itself`}
        </InlineError>
      ) : null}
      {tool === "handles" && asking ? (
        <div
          data-testid="outline-leave"
          className="grid gap-2 rounded-ctl border border-line bg-surf-section p-3"
        >
          <p className="m-0 text-body-sm text-fg">
            {drawing
              ? t`The new outline of ${object} is not closed, so it cannot be saved. Finish it, or discard it and go on.`
              : t`The outline of ${object} crosses itself, so it cannot be saved. Fix it, or discard the change and go on.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onKeepEditing}>
              {drawing ? t`Go on drawing` : t`Fix the outline`}
            </Button>
            <Button onClick={onDiscard}>{t`Discard the change`}</Button>
          </div>
        </div>
      ) : null}
      {tool === "handles" || tool === "brush" ? (
        <OutlineToolButtons
          tool={tool}
          work={work}
          crossing={crossing}
          drawn={drawn}
          extra={tool === "brush" && retyped ? restore : null}
          hint={
            answered ? (
              <span data-testid="outline-cancel-note">
                {t`Cancel drops only the new outline. Your decision stays.`}
              </span>
            ) : (
              t`Nothing is saved before Done.`
            )
          }
          onWork={onWork}
          onCommit={onDone}
          onDiscard={onCancel}
        />
      ) : (
        <>
          {edited ? <div className="flex flex-wrap gap-2">{restore}</div> : null}
          <OutlineFinish
            hint={
              tool === "cut"
                ? t`The split is saved as soon as you draw the line.`
                : t`Cancel leaves the regions as they are.`
            }
          >
            <Button onClick={onCancel}>{t`Cancel`}</Button>
            {tool === "merge" ? (
              <Button variant="primary" disabled={merging < 2} onClick={onMerge}>
                <EditIcon name="merge" />
                {merging < 2 ? t`Merge regions` : t`Merge ${merging} regions`}
              </Button>
            ) : null}
          </OutlineFinish>
        </>
      )}
    </fieldset>
  );
}
