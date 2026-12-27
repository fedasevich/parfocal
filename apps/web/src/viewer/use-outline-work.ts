import { useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Ring } from "../annotations/ai-edit.ts";
import { crossingEdges } from "../annotations/reshape.ts";
import { warnOnLeave } from "../annotations/unsaved-warning.ts";
import type { Whole } from "../annotations/whole-shape.ts";
import { wholeOfItem } from "./current-shape.ts";
import { type KeptOutline, keptOutlines, useKeptOutlines } from "./kept-outlines.ts";
import {
  type OutlineDraft,
  outlineChanged,
  outlineIsOriginal,
  outlineRing,
  outlineShape,
  pushOutline,
  type Sketch,
  sameOutline,
  sketchFrom,
  sketchPoints,
  startOutline,
  startSketch,
} from "./outline-draft.ts";
import { ringOfFix } from "./ring-of-fix.ts";
import type { OutlineWork } from "./stage-outline-tools.tsx";
import type { ReviewFix, ReviewFixes } from "./stage-review-fixes.ts";
import { draftsOutline, ringOfOutline, type ShapeTool } from "./stage-shape-edit.tsx";

export function useOutlineWork({
  fixes,
  objects,
  current,
  currentFix,
  originalRing,
  currentRing,
  currentWhole,
  shapeTool,
  keptPlace,
  canFix,
  canDraw,
  canShape,
  ready,
  pick,
  setShaping,
  setFixing,
  setMerging,
}: {
  fixes: ReviewFixes;
  objects: readonly ReviewObject[];
  current: string | null;
  currentFix: ReviewFix | undefined;
  originalRing: Ring;
  currentRing: Ring;
  currentWhole: Whole | undefined;
  shapeTool: ShapeTool | null;
  keptPlace: string;
  canFix: boolean;
  canDraw: boolean;
  canShape: boolean;
  ready: boolean;
  pick: (object: string) => void;
  setShaping: (next: { readonly object: string; readonly tool: ShapeTool } | null) => void;
  setFixing: (next: { readonly object: string; readonly step: "reasons" } | null) => void;
  setMerging: (next: readonly string[]) => void;
}) {
  const { t } = useLingui();
  const kept = useKeptOutlines(keptPlace);
  const [outline, setOutline] = useState<OutlineDraft | null>(null);
  const [sketch, setSketch] = useState<Sketch | null>(null);
  const [leaving, setLeaving] = useState<{ readonly go: () => void } | null>(null);
  const outlineNow =
    draftsOutline(shapeTool) && current !== null
      ? outline?.object === current
        ? outline
        : startOutline(current, currentRing, originalRing, currentWhole)
      : null;
  const sketchNow =
    outlineNow === null || shapeTool !== "handles"
      ? null
      : (sketch ?? (outlineRing(outlineNow).length < 3 ? startSketch(true) : null));
  const sketched = sketchNow !== null && sketchPoints(sketchNow).length > 0;
  const outlineShown = outlineNow === null ? null : outlineRing(outlineNow);
  const outlineCrossing = useMemo(
    () => (outlineShown === null ? [] : crossingEdges(outlineShown)),
    [outlineShown],
  );
  const outlineDirty = outlineNow !== null && outlineChanged(outlineNow);
  const outlineWork = outlineNow === null ? null : { outline: outlineNow, sketch: sketchNow };
  const outlineSince = useRef<number | undefined>(undefined);
  const changeWork = (next: OutlineWork) => {
    if (outline?.object !== next.outline.object) {
      outlineSince.current = fixes.mark(next.outline.object);
    }
    setLeaving(null);
    setOutline(next.outline);
    setSketch(next.sketch);
    const drawn = next.sketch === null ? [] : sketchPoints(next.sketch);
    if (next.sketch !== null && drawn.length > 0) {
      keptOutlines.keep(keptPlace, next.outline.object, outlineRing(next.outline), {
        alone: next.sketch.alone,
        points: drawn.map(({ x, y }) => [x, y] as const),
      });
    } else if (outlineChanged(next.outline)) {
      keptOutlines.keep(keptPlace, next.outline.object, outlineRing(next.outline));
    } else if (sketched || (outline !== null && outlineChanged(outline))) {
      keptOutlines.drop(keptPlace, next.outline.object);
    }
  };
  const changeOutline = (next: (draft: OutlineDraft) => OutlineDraft) => {
    if (outlineNow !== null) changeWork({ outline: next(outlineNow), sketch: null });
  };
  const sendOutline = (draft: OutlineDraft) => {
    const back = outlineIsOriginal(draft);
    const since = outline === null ? undefined : outlineSince.current;
    keptOutlines.send(keptPlace, draft.object);
    fixes.change(draft.object, { geometry: back ? null : outlineShape(draft) }, since);
    return back;
  };
  const dropOutline = () => {
    setOutline(null);
    setSketch(null);
    setLeaving(null);
  };
  const openOutline = (draw: boolean) => {
    if (current === null || !(draw ? canDraw : canShape)) return;
    if (leftHere !== undefined && (!draw || leftHere.sketch !== undefined)) {
      openLeftOutline(leftHere);
      return;
    }
    setMerging([]);
    setLeaving(null);
    outlineSince.current = fixes.mark(current);
    setOutline(startOutline(current, currentRing, originalRing, currentWhole));
    setSketch(draw ? startSketch(true) : null);
    setShaping({ object: current, tool: "handles" });
  };
  const keepOutline = (asFix: boolean) => {
    if (outlineNow === null || current === null) return;
    const object = current;
    const before = currentFix;
    const back = sendOutline(outlineNow);
    const saved = fixes.mark(object);
    dropOutline();
    if (asFix) setFixing({ object, step: "reasons" });
    fixes.tell(object, {
      message: back
        ? t`The first outline of ${object} is back.`
        : t`New outline saved for ${object}. The AI result is not changed.`,
      undo: () => fixes.restoreOutline(object, before, saved),
    });
  };
  const settleOutline = (go: () => void) => {
    if (sketched) {
      setLeaving({ go });
      return;
    }
    if (!outlineDirty) {
      dropOutline();
      go();
      return;
    }
    if (outlineCrossing.length > 0) {
      setLeaving({ go });
      return;
    }
    keepOutline(false);
    go();
  };
  const finishOutline = () => {
    if (outlineCrossing.length > 0 || sketchNow !== null) return;
    if (outlineDirty) keepOutline(true);
    else dropOutline();
    setShaping(null);
  };
  const discardOutline = () => {
    if (outline !== null) keptOutlines.drop(keptPlace, outline.object);
    dropOutline();
    setShaping(null);
  };
  useEffect(() => {
    if (outline === null || (draftsOutline(shapeTool) && outline.object === current)) return;
    setOutline(null);
    setSketch(null);
    setLeaving(null);
    if (outlineChanged(outline) && crossingEdges(outlineRing(outline)).length === 0) {
      keptOutlines.send(keptPlace, outline.object);
      fixes.change(outline.object, { geometry: outlineShape(outline) }, outlineSince.current);
    }
  }, [outline, shapeTool, current, fixes, keptPlace]);
  const unsavedOutline = outlineDirty || sketched;
  useEffect(() => {
    if (!unsavedOutline) return;
    return warnOnLeave();
  }, [unsavedOutline]);
  const savedRingOf = (id: string): Ring =>
    ringOfOutline(
      ringOfFix(fixes.fixed.get(id)) ?? objects.find((item) => item.object === id)?.outline,
    );
  const wasSaving = useRef(false);
  useEffect(() => {
    if (fixes.saving) {
      wasSaving.current = true;
      return;
    }
    if (wasSaving.current) {
      wasSaving.current = false;
      keptOutlines.settle(keptPlace);
      return;
    }
    if (!fixes.loaded || !ready) return;
    for (const item of kept) {
      if (!item.sending) continue;
      if (sameOutline(savedRingOf(item.object), item.ring))
        keptOutlines.drop(keptPlace, item.object);
      else keptOutlines.refuse(keptPlace, item.object);
    }
  });
  const leftOutlines =
    canFix && fixes.loaded && shapeTool === null && !fixes.saving
      ? kept.filter(
          (item) =>
            !item.sending &&
            !fixes.fates.has(item.object) &&
            objects.some(({ object }) => object === item.object),
        )
      : [];
  const leftHere = leftOutlines.find((item) => item.object === current);
  const leftOutline = leftHere ?? leftOutlines[0];
  const openLeftOutline = (left: KeptOutline) => {
    const item = objects.find((candidate) => candidate.object === left.object);
    if (item === undefined) return;
    const fix = fixes.fixed.get(left.object);
    const original = ringOfOutline(item.outline);
    const now = savedRingOf(left.object);
    if (current !== left.object) pick(left.object);
    setFixing(null);
    outlineSince.current = fixes.mark(left.object);
    const { sketch: drawn } = left;
    setSketch(
      drawn === undefined
        ? null
        : sketchFrom(
            drawn.alone,
            drawn.points.map(([x, y]) => ({ x, y })),
          ),
    );
    setLeaving(null);
    const start = startOutline(left.object, now, original, wholeOfItem(item, fix));
    setOutline(
      left.ring.length < 3 || sameOutline(now, left.ring) ? start : pushOutline(start, left.ring),
    );
    setShaping({ object: left.object, tool: "handles" });
  };
  const openShape = (object: string) => {
    if (leftHere === undefined) setShaping({ object, tool: "handles" });
    else openLeftOutline(leftHere);
  };
  const switchTool = (tool: ShapeTool) => {
    if (current === null) return;
    const go = () => {
      setMerging([]);
      setShaping({ object: current, tool });
    };
    if (draftsOutline(tool) && !sketched && outlineCrossing.length === 0) {
      setLeaving(null);
      go();
    } else settleOutline(go);
  };
  return {
    outlineNow,
    outlineShown,
    outlineDirty,
    outlineWork,
    outlineCrossing,
    sketched,
    leaving,
    leftOutline,
    stay: () => setLeaving(null),
    changeWork,
    changeOutline,
    sendOutline,
    dropOutline,
    openOutline,
    settleOutline,
    finishOutline,
    discardOutline,
    openLeftOutline,
    openShape,
    switchTool,
  };
}
