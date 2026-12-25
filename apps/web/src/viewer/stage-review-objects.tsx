import { useLingui } from "@lingui/react/macro";
import { ApiError, type ReviewObject } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { geometryOf, inRing, type Ring } from "../annotations/ai-edit.ts";
import { loadClipper } from "../annotations/brush.ts";
import { clickSlopScreenPixels } from "../annotations/click-press.ts";
import { crossingEdges } from "../annotations/reshape.ts";
import { keeperOf, mergeRings } from "../annotations/split-merge.ts";
import { slideAt } from "../annotations/stage-pointer.ts";
import { isTyping } from "../keys/registry.ts";
import { useAnswerKeys } from "../screens/review/answer-keys.ts";
import { rawFor } from "../screens/review/decision-mapping.ts";
import {
  answerCount,
  answersOf,
  type Count,
  countWord,
  rawLabel,
  shownCode,
  showsClaim,
} from "../screens/review/decision-style.ts";
import {
  disagreeOptions,
  reasonDraft,
  toggleReasonLabel,
} from "../screens/review/disagree-reasons.ts";
import { myDisplaySettings } from "../screens/review/display-tab.tsx";
import { coachShown, useGuidedCoach } from "../screens/review/guided-coach.ts";
import { orderObjects } from "../screens/review/guided-drive.ts";
import { useNoteKey } from "../screens/review/note-key.ts";
import { useObjectKeys } from "../screens/review/object-keys.ts";
import { useReviewSession } from "../screens/review/review-data.ts";
import { pendingOrder } from "../screens/review/review-order-state.ts";
import { ReviewOrderTabNotice } from "../screens/review/review-order-state.tsx";
import { answerFromDecision } from "../screens/review/review-state.ts";
import {
  storedType,
  type TypeOption,
  typeAnswers,
  typeChoice,
  typeOptions,
  typesCells,
} from "../screens/review/type-bar.ts";
import { useDecisionSaves } from "../screens/review/use-decision-saves.ts";
import { personalPanelValues, useDisplayDefaults } from "../shell/display-defaults.ts";
import { useLabDecisionCutoff } from "../shell/resolved-settings.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { useCellTiming } from "../telemetry/use-task-timing.ts";
import {
  type CalmCamera,
  type CalmStep,
  calmStep,
  landingCamera,
  landingPower,
  stageCalmView,
} from "./calm-camera.ts";
import { reviewObjectOf } from "./focus-object.ts";
import { DockCard } from "./inspector-slots.tsx";
import { correctionsBeforeLearning, typeLabelsOf } from "./learner-offer.ts";
import type { ViewerModule } from "./magnification-control.tsx";
import {
  copyOutline,
  type OutlineDraft,
  outlineChanged,
  outlineIsOriginal,
  outlineRing,
  type Sketch,
  sketchPoints,
  startOutline,
  startSketch,
} from "./outline-draft.ts";
import { ringOfFix } from "./ring-of-fix.ts";
import { studyMarks, useSampledPlaces } from "./sampled-places.ts";
import { StageAiReading } from "./stage-ai-reading.tsx";
import { StageCellTypeBar } from "./stage-cell-type-bar.tsx";
import { StageCellsGrid } from "./stage-cells-grid.tsx";
import { clickPickReachScreenPixels, objectAtPoint } from "./stage-click-pick.ts";
import { StageCoachAnswerTip, StageCoachOnSlide, StageCoachStepTip } from "./stage-coach.tsx";
import { StageFocusCard } from "./stage-focus.tsx";
import {
  cellsInTissueOrder,
  framedArea,
  guidedZoomLimit,
  nextOpenObject,
  outlineArea,
  outlineCentre,
  reviewMinSide,
} from "./stage-geometry.ts";
import { type GuidedFix, StageGuidedCard } from "./stage-guided-card.tsx";
import { StageGuidedView } from "./stage-guided-view.tsx";
import { useStageRulers } from "./stage-measurements.tsx";
import { StageObjectsPanel } from "./stage-objects-panel.tsx";
import { RecordedOpinion, StageGuidedReadyCard } from "./stage-opinion.tsx";
import { StageOpinionBack } from "./stage-opinion-back.tsx";
import { type OutlineWork, StageOutlineTools } from "./stage-outline-tools.tsx";
import { type ReviewFate, type ReviewFix, useReviewFixes } from "./stage-review-fixes.ts";
import { ObjectOutlines } from "./stage-review-outlines.tsx";
import {
  type MergeCandidate,
  ringOfOutline,
  type ShapeTool,
  StageShapeEdit,
  StageShapeEditBar,
  StageShapeFateBar,
} from "./stage-shape-edit.tsx";
import { StageSlideMarks, sampleOf, useSampleCollapsed } from "./stage-slide-marks.tsx";
import { StageTypePicker } from "./stage-type-picker.tsx";
import { StageUnderSlide } from "./stage-under-slide.tsx";
import { ShowTypeBarButton, useTypeBarHidden } from "./type-bar-hidden.tsx";
import { useDecisionUndo } from "./use-decision-undo.ts";
import { type MissedDrawing, useMissedMode } from "./use-missed-mode.ts";
import { useReviewCellHover } from "./use-review-cell-hover.ts";
import { useScoreHidden } from "./use-score-hidden.ts";
import { type StageClick, useUnselect } from "./use-unselect.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

const StageModelWarnings = lazy(() =>
  import("./stage-ai-record.tsx").then((module) => ({ default: module.StageModelWarnings })),
);

const StageAiRecord = lazy(() =>
  import("./stage-ai-record.tsx").then((module) => ({ default: module.StageAiRecord })),
);

const StageObjectTable = lazy(() =>
  import("./stage-object-table.tsx").then((module) => ({ default: module.StageObjectTable })),
);

const StageLearner = lazy(() =>
  import("./stage-learner.tsx").then((module) => ({ default: module.StageLearner })),
);

const onControl = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest("button, a, input, textarea, select, [role=dialog]") !== null;

export function StageReviewObjects({
  engine,
  module,
  stage = null,
  taskId,
  slideId,
  object,
  guided = false,
  cellsGrid = false,
  jumpRequest = null,
  focus = null,
  doneRequest = 0,
  onComments,
  onNote,
  onCurrent,
  drawing,
  answersOff,
  readOnly = false,
  recordedOpinionReason,
  onOpenSubmit,
  submitBusy = false,
  submitted = false,
  sending = false,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  stage?: HTMLElement | null;
  taskId: string;
  slideId: string;
  object: string | undefined;
  guided?: boolean;
  cellsGrid?: boolean;
  jumpRequest?: { readonly id: string; readonly count: number } | null;
  focus?: { onShowUi: () => void } | null;
  doneRequest?: number;
  onComments: (object: string) => void;
  onNote?: (object: string) => void;
  onCurrent?: (object: string | null) => void;
  drawing?: MissedDrawing;
  answersOff?: string | undefined;
  readOnly?: boolean;
  recordedOpinionReason?: string | undefined;
  onOpenSubmit?: (() => void) | undefined;
  submitBusy?: boolean;
  submitted?: boolean;
  sending?: boolean;
}) {
  const { t } = useLingui();
  const stored = useReviewSession(taskId, slideId);
  const missed = useMissedMode(drawing, stored.added.length);
  const labCutoff = useLabDecisionCutoff();
  const defaults = useDisplayDefaults();
  const scoreHidden = useScoreHidden();
  const settings = useMemo(
    () => myDisplaySettings(stored.myDisplay, labCutoff, personalPanelValues(defaults)),
    [stored.myDisplay, labCutoff, defaults],
  );
  const objects = useMemo(
    () =>
      guided
        ? orderObjects(stored.objects, settings.order, `${taskId}:${slideId}`)
        : stored.objects,
    [guided, stored.objects, settings.order, taskId, slideId],
  );
  const session = { ...stored, objects };
  const [pending, setPending] = useState<ReadonlyMap<string, Count>>(new Map());
  const saves = useDecisionSaves(session, session.style, (object) =>
    setPending((before) => {
      if (!before.has(object)) return before;
      const next = new Map(before);
      next.delete(object);
      return next;
    }),
  );
  const hold = (object: string, value: Count) =>
    setPending((before) => new Map(before).set(object, value));
  const savedKey = [...session.decisions.keys()].join();
  useEffect(() => {
    const saved = savedKey.split(",");
    setPending((before) => {
      const kept = [...before].filter(([object]) => !saved.includes(object));
      return kept.length === before.size ? before : new Map(kept);
    });
  }, [savedKey]);
  const tellNotTakenBack = (objectId: string) =>
    showUndoToast({ message: t`The change to ${objectId} could not be taken back.` });
  const fixes = useReviewFixes(
    taskId,
    slideId,
    session.ready,
    (objectId, error, what) => {
      if (what === "restore") return tellNotTakenBack(objectId);
      const detail =
        error instanceof ApiError ? (error.problem?.detail ?? error.problem?.title) : null;
      showUndoToast({
        message: detail
          ? t`The outline of ${objectId} was not saved. ${detail}`
          : t`The outline of ${objectId} was not saved.`,
      });
    },
    saves.history.seal,
  );
  const unsplit = (objectId: string) =>
    void fixes.unsplit(objectId).then((saved) => {
      if (!saved) tellNotTakenBack(objectId);
    });
  const [fixing, setFixing] = useState<{
    readonly object: string;
    readonly step: "reasons" | "type";
  } | null>(null);
  const [shaping, setShaping] = useState<{
    readonly object: string;
    readonly tool: ShapeTool;
  } | null>(null);
  const [merging, setMerging] = useState<readonly string[]>([]);
  const [outline, setOutline] = useState<OutlineDraft | null>(null);
  const [sketch, setSketch] = useState<Sketch | null>(null);
  const [leaving, setLeaving] = useState<{ readonly go: () => void } | null>(null);
  const order = objects.map((item) => item.object);
  const decided = new Set([...session.decisions.keys(), ...pending.keys()]);
  const allDecided = order.length > 0 && order.every((id) => decided.has(id));
  const wanted = reviewObjectOf(object, objects);
  const [chosen, setCurrent] = useState<string | null>(wanted ?? null);
  const [gridOpen, setGridOpen] = useState(cellsGrid);
  const [done, setDone] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [seenRequest, setSeenRequest] = useState(doneRequest);
  if (doneRequest !== seenRequest) {
    setSeenRequest(doneRequest);
    if (guided) setDone(true);
  }
  const hasCells = objects.some((item) => item.kind === "cell");
  const current =
    chosen ??
    (guided || focus !== null ? (nextOpenObject(order, decided, null) ?? order[0] ?? null) : null);
  const places = useSampledPlaces(session, current);
  const canFix = guided && focus === null && !readOnly && answersOff === undefined;
  const fixStep = canFix && fixing !== null && fixing.object === current ? fixing.step : null;
  useNoteKey(() => {
    if (current !== null && decided.has(current)) onNote?.(current);
  });
  const measurements = useStageRulers(!guided);
  const rulers = measurements?.rulers ?? [];
  const flyTo = (id: string | null) => {
    const area = framedArea(
      outlineArea(
        objects.find((item) => item.object === id)?.outline ??
          rulers.find((item) => item.label === id)?.points,
        reviewMinSide,
      ),
      settings.zoom,
    );
    if (area !== null) void engine.flyToArea(area, guidedZoomLimit);
  };
  const keptGoal = useRef<CalmCamera | null>(null);
  const fitted = useRef(false);
  const keepZoomOn = (id: string) => {
    const wasFitted = fitted.current;
    fitted.current = false;
    if (!settings.keepZoom || wasFitted) return false;
    const area = outlineArea(objects.find((item) => item.object === id)?.outline);
    const view = stageCalmView();
    const flying = engine.getMotion() === "flying";
    const from = flying ? keptGoal.current : engine.getCamera();
    if (area === null || view === null || from === null) return false;
    const centre = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
    const move = calmStep(from, view, {
      ...centre,
      size: Math.max(area.width, area.height),
    });
    if (move.kind === "fly") return false;
    const goal = landingCamera(view, centre, from.zoom);
    keptGoal.current = goal;
    void engine.flyTo(goal);
    return true;
  };
  const pick = (id: string | null) => {
    if (id === null) return;
    setDone(false);
    setCurrent(id);
    if (keepZoomOn(id)) return;
    keptGoal.current = null;
    flyTo(id);
  };
  const focusedObject = useRef<string | null>(null);
  useEffect(() => {
    if (wanted === undefined || focusedObject.current === wanted) return;
    focusedObject.current = wanted;
    setDone(false);
    setCurrent(wanted);
    const area = framedArea(
      outlineArea(objects.find((item) => item.object === wanted)?.outline, reviewMinSide),
      settings.zoom,
    );
    if (area !== null) void engine.flyToArea(area, guidedZoomLimit);
  }, [wanted, objects, engine, settings.zoom]);
  const stepGoal = useRef<CalmCamera | null>(null);
  const stepTo = (id: string) => {
    const cell = outlineCentre(objects.find((item) => item.object === id)?.outline);
    const view = stageCalmView();
    const flying = engine.getMotion() === "flying";
    const from = flying ? stepGoal.current : engine.getCamera();
    const move: CalmStep =
      cell === null || view === null || from === null
        ? { kind: "fly" }
        : calmStep(from, view, { x: cell.x, y: cell.y, size: cell.radius * 2 });
    setDone(false);
    setCurrent(id);
    if (move.kind === "stay") return;
    if (move.kind === "fly") return landOnCell(id);
    stepGoal.current = move.camera;
    void engine.flyTo(move.camera);
  };
  const landOnCell = (id: string) => {
    const cell = outlineCentre(objects.find((item) => item.object === id)?.outline);
    const spacing = engine.getSlide()?.micronsPerPixel ?? null;
    const power = landingPower(
      module.scanObjective(spacing) ?? module.effectiveMagnification(0, spacing),
    );
    if (cell === null || spacing === null || power === null) {
      stepGoal.current = null;
      flyTo(id);
      return;
    }
    const zoom = module.zoomForMagnification(spacing, power);
    const goal = landingCamera(stageCalmView(), cell, zoom);
    stepGoal.current = goal;
    void engine.flyTo(goal);
  };
  const pickInStrip = (id: string) => {
    setDone(false);
    setCurrent(id);
    landOnCell(id);
  };
  const ready = session.ready && objects.length > 0;
  const orderWait = pendingOrder(session.order, session.ready);
  const coach = useGuidedCoach(guided && object === undefined);
  const coachOn =
    guided && coachShown(coach.open, ready ? objects.length : 0, answersOff === undefined);
  const opening = useRef(true);
  const reported = useRef(onCurrent);
  reported.current = onCurrent;
  const opensOnOpinion =
    guided && object === undefined && answersOff === undefined && !readOnly && allDecided;
  useEffect(() => {
    if (!ready || !opening.current) return;
    opening.current = false;
    if (opensOnOpinion) {
      setDone(true);
      return;
    }
    const area = framedArea(
      outlineArea(objects.find((item) => item.object === current)?.outline, reviewMinSide),
      settings.zoom,
    );
    if (area !== null) void engine.flyToArea(area, guidedZoomLimit);
  }, [ready, objects, engine, current, opensOnOpinion, settings.zoom]);
  useEffect(() => {
    if (ready) reported.current?.(current);
  }, [ready, current]);
  const advance = (answered: string) => {
    const next = nextOpenObject(order, new Set([...decided, answered]), answered);
    if (next === null) setDone(true);
    else pick(next);
  };
  const openReasons = (item: ReviewObject) => {
    setCurrent(item.object);
    setShaping(null);
    setFixing({ object: item.object, step: "reasons" });
  };
  const answer = (item: ReviewObject, raw: string) => {
    if (answersOff !== undefined) return;
    const value = answerCount(session.style, session.classes, item, raw);
    if (value === undefined) return;
    const stored = session.decisions.get(item.object);
    const again =
      stored !== undefined &&
      answerFromDecision(stored, session.style, item, session.classes).raw === raw;
    if (!again) {
      const order = saves.save(item.object, raw, value);
      hold(item.object, value);
      const word =
        session.style.kind === "agree" || raw === "unsure"
          ? countWord[value].toLowerCase()
          : rawLabel(session.style, raw, session.classes);
      tellDecided(order, item, word);
    }
    if (canFix && session.style.kind !== "blind" && value === "disagree") {
      openReasons(item);
      return;
    }
    if (guided && settings.auto) advance(item.object);
    else setCurrent(item.object);
  };
  const currentItem = objects.find((item) => item.object === current);
  useCellTiming(currentItem?.object, !readOnly && currentItem?.kind === "cell");
  const currentOutline = currentItem?.outline;
  const currentArea = useMemo(
    () => framedArea(outlineArea(currentOutline, reviewMinSide), settings.zoom),
    [currentOutline, settings.zoom],
  );
  const previousZoom = useRef(settings.zoom);
  useEffect(() => {
    if (previousZoom.current === settings.zoom) return;
    previousZoom.current = settings.zoom;
    if (!guided || !ready || done || fitted.current || current === null || currentArea === null) {
      return;
    }
    keptGoal.current = null;
    void engine.flyToArea(currentArea, guidedZoomLimit);
  }, [settings.zoom, guided, ready, done, current, currentArea, engine]);
  const currentFix = current === null ? undefined : fixes.fixed.get(current);
  const originalRing = useMemo(() => ringOfOutline(currentOutline), [currentOutline]);
  const currentRing = useMemo(() => {
    const fixedRing = ringOfFix(currentFix);
    return fixedRing === null ? originalRing : ringOfOutline(fixedRing);
  }, [currentFix, originalRing]);
  const currentFate = current === null ? undefined : fixes.fates.get(current);
  const canSplit = currentItem?.kind === "region";
  const canDraw =
    canFix &&
    session.style.kind !== "blind" &&
    !done &&
    stage !== null &&
    current !== null &&
    currentFate === undefined;
  const canShape = canDraw && currentRing.length >= 3;
  const candidates = useMemo(
    (): MergeCandidate[] =>
      objects.flatMap((item) => {
        if (item.kind !== "region" || fixes.fates.has(item.object)) return [];
        const fix = fixes.fixed.get(item.object);
        if (fix?.deleted) return [];
        const ring: Ring = ringOfOutline(ringOfFix(fix) ?? item.outline);
        return ring.length >= 3 ? [{ object: item.object, ring }] : [];
      }),
    [objects, fixes.fates, fixes.fixed],
  );
  const splitCurrent = (parts: readonly Ring[]) => {
    if (current === null) return;
    const parent = current;
    const count = parts.length;
    setShaping(null);
    void fixes.split(parent, parts).then((saved) => {
      if (!saved) {
        showUndoToast({ message: t`${parent} could not be split. Nothing was changed.` });
        return;
      }
      showUndoToast({
        message: t`${parent} is split into ${count} parts. The AI result is not changed.`,
        undo: () => unsplit(parent),
      });
    });
  };
  const fateLine = (object: string, fate: ReviewFate) => {
    if (fate.kind === "merged") return t`${object} is merged into ${fate.into}.`;
    const parts = fate.parts.map((part) => part.object).join(", ");
    return t`${object} is split into ${parts}.`;
  };
  const mergeCurrent = async () => {
    if (current === null) return;
    const chosen = merging.includes(current) ? merging : [current, ...merging];
    const rings = chosen.flatMap((id) => {
      const ring = candidates.find((item) => item.object === id)?.ring;
      return ring === undefined ? [] : [ring];
    });
    const notMerged = () =>
      showUndoToast({ message: t`The regions could not be merged. Nothing was changed.` });
    const clipped = await loadClipper().then(
      () => true,
      () => false,
    );
    if (!clipped) return notMerged();
    const outline = rings.length === chosen.length ? mergeRings(rings) : null;
    const keeper = keeperOf(chosen);
    if (outline === null || keeper === null) {
      showUndoToast({ message: t`Only regions that touch or overlap can be merged.` });
      return;
    }
    setShaping(null);
    setMerging([]);
    const saved = await fixes.merge(chosen, outline);
    if (!saved) return notMerged();
    const count = chosen.length;
    showUndoToast({
      message: t`${count} regions merged into ${keeper}. The AI result is not changed.`,
      undo: () => unsplit(keeper),
    });
  };
  const mergeRunning = useRef(false);
  const mergeOnce = () => {
    if (mergeRunning.current) return;
    mergeRunning.current = true;
    void mergeCurrent().finally(() => {
      mergeRunning.current = false;
    });
  };
  const shapeTool =
    fixStep !== "type" &&
    shaping?.object === current &&
    (canShape || (canDraw && shaping?.tool === "handles"))
      ? (shaping?.tool ?? null)
      : null;
  const busy = fixStep !== null || shapeTool !== null;
  const outlineNow =
    shapeTool === "handles" && current !== null
      ? outline?.object === current
        ? outline
        : startOutline(current, currentRing, originalRing)
      : null;
  const sketchNow =
    outlineNow === null
      ? null
      : (sketch ?? (outlineRing(outlineNow).length < 3 ? startSketch(true) : null));
  const sketched = sketchNow !== null && sketchPoints(sketchNow).length > 0;
  const outlineShown = outlineNow === null ? null : outlineRing(outlineNow);
  const outlineCrossing = useMemo(
    () => (outlineShown === null ? [] : crossingEdges(outlineShown)),
    [outlineShown],
  );
  const outlineDirty = outlineNow !== null && outlineChanged(outlineNow);
  const askingToLeave = leaving !== null && shapeTool === "handles";
  const outlineWork = outlineNow === null ? null : { outline: outlineNow, sketch: sketchNow };
  const changeWork = (next: OutlineWork) => {
    setLeaving(null);
    setOutline(next.outline);
    setSketch(next.sketch);
  };
  const dropOutline = () => {
    setOutline(null);
    setSketch(null);
    setLeaving(null);
  };
  const openOutline = (draw: boolean) => {
    if (current === null || !(draw ? canDraw : canShape)) return;
    setMerging([]);
    setLeaving(null);
    setOutline(copyOutline(current, currentRing, originalRing));
    setSketch(draw ? startSketch(true) : null);
    setShaping({ object: current, tool: "handles" });
  };
  const keepOutline = (asFix: boolean) => {
    if (outlineNow === null || current === null) return;
    const object = current;
    const back = outlineIsOriginal(outlineNow);
    const before = currentFix;
    if (back && !before?.classId) fixes.restore(object, undefined);
    else fixes.change(object, { geometry: back ? null : geometryOf(outlineRing(outlineNow)) });
    dropOutline();
    if (asFix) setFixing({ object, step: "reasons" });
    showUndoToast({
      message: back
        ? t`The first outline of ${object} is back.`
        : t`New outline saved for ${object}. The AI result is not changed.`,
      undo: () => fixes.restore(object, before),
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
    dropOutline();
    setShaping(null);
  };
  useEffect(() => {
    if (outline === null || (shapeTool === "handles" && outline.object === current)) return;
    setOutline(null);
    setSketch(null);
    setLeaving(null);
    if (outlineChanged(outline) && crossingEdges(outlineRing(outline)).length === 0) {
      fixes.change(outline.object, { geometry: geometryOf(outlineRing(outline)) });
    }
  }, [outline, shapeTool, current, fixes]);
  const shapeEntry = canShape && fixStep === null && shapeTool === null;
  useEffect(() => {
    if (!shapeEntry || stage === null || current === null) return;
    const open = () => setShaping({ object: current, tool: "handles" });
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.defaultPrevented) return;
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (isTyping(event.target) || onControl(event.target)) return;
      event.preventDefault();
      open();
    };
    const doubleClick = (event: MouseEvent) => {
      if (!(event.target instanceof Node) || !stage.contains(event.target)) return;
      if (!inRing(currentRing, slideAt(engine, stage, event))) return;
      event.stopPropagation();
      event.preventDefault();
      open();
    };
    const page = stage.ownerDocument;
    window.addEventListener("keydown", key);
    page.addEventListener("dblclick", doubleClick, true);
    return () => {
      window.removeEventListener("keydown", key);
      page.removeEventListener("dblclick", doubleClick, true);
    };
  }, [shapeEntry, stage, current, currentRing, engine]);
  const clickPicks = ready && !busy && !done && focus === null && stage !== null;
  useReviewCellHover(session, fixes.fixed, fixes.fates, ready && !busy);
  const isCell = (id: string) => objects.find((item) => item.object === id)?.kind === "cell";
  const { click, lastCell } = useUnselect({
    enabled: clickPicks && !guided,
    current,
    isCell,
    onPick: (id) => (isCell(id) ? stepTo(id) : pick(id)),
    onClear: () => setCurrent(null),
  });
  const clickAt = useEffectEvent((clicked: StageClick) => click(clicked));
  useEffect(() => {
    const area = stage?.closest<HTMLElement>('[data-testid="slide-stage"]') ?? null;
    if (!clickPicks || stage === null || area === null) return;
    let down: { x: number; y: number } | null = null;
    const onDown = (event: PointerEvent) => {
      down = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    };
    const onUp = (event: PointerEvent) => {
      const start = down;
      down = null;
      if (start === null || event.button !== 0) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > clickSlopScreenPixels)
        return;
      if (area.dataset.tool !== "select") return;
      if (stage.dataset.pointerClaims !== undefined) return;
      if (!(event.target instanceof Element) || onControl(event.target)) return;
      if (event.target.closest('[role="toolbar"], [data-testid="context-bar"]')) return;
      const hit = objectAtPoint(
        objects,
        slideAt(engine, stage, event),
        clickPickReachScreenPixels / 2 ** engine.getCamera().zoom,
        (id) => fixes.fates.has(id) || fixes.fixed.get(id)?.deleted === true,
      );
      clickAt({ hit, onTissue: stage.contains(event.target), at: event.timeStamp });
    };
    area.addEventListener("pointerdown", onDown, true);
    area.addEventListener("pointerup", onUp, true);
    return () => {
      area.removeEventListener("pointerdown", onDown, true);
      area.removeEventListener("pointerup", onUp, true);
    };
  }, [clickPicks, stage, engine, objects, fixes.fates, fixes.fixed]);
  const typedCell =
    currentItem?.kind === "cell" &&
    typesCells(session.style) &&
    outlineArea(currentItem.outline) !== null
      ? currentItem
      : null;
  const [typeBarHidden, setTypeBarHidden] = useTypeBarHidden(
    slideId,
    typedCell !== null && !readOnly && !busy,
  );
  const decideType = (cell: ReviewObject, id: string) => {
    if (answersOff !== undefined) return;
    const option = typeOptions.find((item) => item.id === id);
    if (option === undefined) {
      if (id === "unsure") {
        const order = saves.save(cell.object, rawFor(session.style, "unsure", cell), "unsure");
        hold(cell.object, "unsure");
        tellDecided(order, cell, countWord.unsure.toLowerCase());
      }
    } else {
      const choice = typeChoice(session.style, option, cell, session.classes);
      const stored = session.decisions.get(cell.object);
      const kept =
        option.id === "notcell" &&
        stored?.answer === choice.raw &&
        stored.reasons.includes("not_a_cell");
      if (!kept) {
        const order = saves.save(cell.object, choice.raw, choice.value, choice.draft);
        hold(cell.object, choice.value);
        const named = option.id !== "keep" && option.id !== "notcell";
        tellDecided(order, cell, named ? option.label : countWord[choice.value].toLowerCase());
      }
      if (canFix && option.id === "notcell") {
        openReasons(cell);
        return;
      }
    }
    if (guided) advance(cell.object);
  };
  const stepToOpenCell = (answered: ReviewObject) => {
    if (guided || !gridOpen || answersOff !== undefined || answered.kind !== "cell") return;
    const cellOrder = cellsInTissueOrder(objects).map((item) => item.object);
    const next = nextOpenObject(cellOrder, new Set([...decided, answered.object]), answered.object);
    if (next !== null) stepTo(next);
  };
  useAnswerKeys(
    typeAnswers,
    (raw) => {
      if (typedCell === null) return;
      decideType(typedCell, raw);
      stepToOpenCell(typedCell);
    },
    ready && typedCell !== null && !busy,
  );
  const listKeysLive =
    ready && !guided && focus === null && currentItem !== undefined && typedCell === null;
  useAnswerKeys(
    answersOf(session.style, session.classes, currentItem),
    (raw) => {
      if (currentItem === undefined) return;
      answer(currentItem, raw);
      stepToOpenCell(currentItem);
    },
    listKeysLive,
  );
  const sample = useMemo(() => sampleOf(objects), [objects]);
  const collapsed = useSampleCollapsed(engine, sample);
  const wholeSlide = () => {
    setCurrent(null);
    void engine.flyToFit();
  };
  const index = current === null ? -1 : order.indexOf(current);
  const stepKeysLive = guided && ready && focus === null;
  const stepping = stepKeysLive && !done && !busy;
  const leaveFor = (target: string | null | undefined) => {
    if (target === null || target === undefined) return;
    setMerging([]);
    setShaping(null);
    setFixing(null);
    pick(target);
  };
  const backToObjects = () => leaveFor(current ?? order[0]);
  const showUndone = (undone: readonly string[]) => {
    setPending((before) => new Map([...before].filter(([id]) => !undone.includes(id))));
    const [object] = undone;
    if (undone.length !== 1 || object === undefined) return;
    if (object !== current) {
      if (!guided && isCell(object)) stepTo(object);
      else leaveFor(object);
    }
    setDone(false);
    setMerging([]);
    setShaping(null);
    setFixing(null);
  };
  const handedIn = submitted || session.opinion?.draft === false;
  const offerUndo = useDecisionUndo({
    stage,
    saves,
    allowed: ready && answersOff === undefined && !readOnly && !handedIn && !sending,
    finished: handedIn,
    keysHeld: shapeTool !== null,
    settle: settleOutline,
    onUndone: showUndone,
  });
  const tellDecided = (order: number | null, item: ReviewObject, word: string) => {
    const code = shownCode(item);
    offerUndo(order, t`${code}: ${word}`);
  };
  const markNotNucleus = (object: string) => {
    const item = objects.find((candidate) => candidate.object === object);
    if (item === undefined || answersOff !== undefined || session.decisions.has(object)) return;
    const options = disagreeOptions(item.kind, item.class_name, session.classes);
    const notCell = options.filter((option) => option.code === "not_a_cell");
    const chosen = reasonDraft(
      notCell.map((option) => option.label),
      options,
    );
    const raw = rawFor(session.style, "disagree", item);
    const order = saves.save(object, raw, "disagree", chosen);
    hold(object, "disagree");
    tellDecided(order, item, t`not a nucleus, counts as disagree`);
  };
  const everyObjectDecided = order.length > 0 && order.every((id) => decided.has(id));
  const stepNext = () => {
    if (done) return backToObjects();
    const target = order[index + 1] ?? nextOpenObject(order, decided, current);
    if (target === null && everyObjectDecided && answersOff === undefined) {
      setMerging([]);
      setShaping(null);
      setFixing(null);
      setDone(true);
      return;
    }
    leaveFor(target);
  };
  const stepPrevious = () =>
    done ? backToObjects() : leaveFor(index > 0 ? order[index - 1] : null);
  useAnswerKeys(
    answersOf(session.style, session.classes, currentItem),
    (raw) => {
      if (currentItem !== undefined) answer(currentItem, raw);
    },
    stepping && typedCell === null && currentItem !== undefined,
  );
  const stepNextKept = () => settleOutline(stepNext);
  const stepPreviousKept = () => settleOutline(stepPrevious);
  useObjectKeys(stepNextKept, stepPreviousKept, stepKeysLive);
  const jump = (id: string) =>
    pick(
      id === "cells"
        ? (objects.find((item) => item.kind === "cell" && !decided.has(item.object))?.object ??
            objects.find((item) => item.kind === "cell")?.object ??
            null)
        : id,
    );
  const [seenJump, setSeenJump] = useState(jumpRequest?.count ?? 0);
  if (jumpRequest !== null && jumpRequest.count !== seenJump) {
    setSeenJump(jumpRequest.count);
    if (jumpRequest.id === "cells") setGridOpen(true);
    jump(jumpRequest.id);
  }
  const toggleReason = (item: ReviewObject, reason: string) => {
    const decision = session.decisions.get(item.object);
    if (decision === undefined) return;
    const kept = answerFromDecision(decision, session.style, item, session.classes);
    const options = disagreeOptions(item.kind, item.class_name, session.classes);
    const reasons = toggleReasonLabel(kept.reasons, reason, options);
    void saves.saveReasons(
      item.object,
      kept.raw,
      kept.value,
      reasonDraft(reasons, options),
      kept.note,
    );
    const boundary = options.find((option) => option.code === "boundary_off")?.label;
    if (reason !== boundary) return;
    if (reasons.includes(reason)) {
      if (shapeTool === null) openOutline(false);
    } else if (shapeTool === "handles" && !outlineDirty && !sketched) discardOutline();
  };
  const saveFix = (item: ReviewObject, change: Partial<ReviewFix>, message: string) => {
    const before = fixes.change(item.object, change);
    setFixing({ object: item.object, step: "reasons" });
    showUndoToast({
      message,
      undo: () => fixes.restore(item.object, before),
    });
  };
  const fixFor = (item: ReviewObject): GuidedFix => ({
    open: fixStep !== null,
    offered: canFix && session.style.kind !== "blind",
    editing: shapeTool !== null,
    shapeable: canShape,
    onEditShape:
      shapeEntry && current === item.object
        ? () => setShaping({ object: item.object, tool: "handles" })
        : null,
    typePicker:
      fixStep === "type" ? (
        <StageTypePicker
          object={item}
          classes={session.classes}
          chosen={fixes.fixOf(item.object)?.classId ?? null}
          onPick={(classId) => {
            const name = session.classes.find((entry) => entry.id === classId)?.name ?? "";
            saveFix(
              item,
              { classId },
              t`${item.object} saved as ${name}. The AI result is not changed.`,
            );
          }}
          onCancel={() => setFixing({ object: item.object, step: "reasons" })}
        />
      ) : null,
    onReason: (reason) => toggleReason(item, reason),
    onBack: () =>
      settleOutline(() => {
        setShaping(null);
        setFixing(null);
      }),
    onFix: (what) => {
      if (what === "type") {
        settleOutline(() => setFixing({ object: item.object, step: "type" }));
        return;
      }
      setFixing({ object: item.object, step: "reasons" });
      settleOutline(() => openOutline(what === "outline"));
    },
  });
  const resultSetId = session.task?.slides.find((item) => item.slide_id === slideId)?.result_set_id;
  const recordOf =
    ready && !session.task?.drawn && !scoreHidden && showsClaim(session.style)
      ? (resultSetId ?? null)
      : null;
  const taught = typeLabelsOf(session);
  const learning =
    recordOf !== null &&
    !readOnly &&
    answersOff === undefined &&
    taught.corrections >= correctionsBeforeLearning;
  const retypeSimilar = (id: string, typeId: string, next: string | null) => {
    const cell = objects.find((item) => item.object === id);
    if (cell === undefined) return;
    decideType(cell, typeId);
    if (next !== null) pick(next);
  };
  const tableOffered = !guided && ready && focus === null && showsClaim(session.style);
  const answersBelow = guided && settings.buttons === "bottom" && focus === null && !readOnly;
  const coachPart = coachOn ? (
    <StageCoachAnswerTip
      keys={answersOf(session.style, session.classes, currentItem).map((item) => item.key)}
    />
  ) : answersOff === undefined ? (
    <Button variant="ghost" size="sm" className="w-fit px-0" onClick={coach.reopen}>
      {t`How guided review works`}
    </Button>
  ) : null;
  return (
    <>
      <ObjectOutlines
        engine={engine}
        module={module}
        objects={objects}
        classes={session.classes}
        current={current}
        collapsed={collapsed}
        decisions={session.decisions}
        settings={settings}
        fixed={fixes.fixed}
        fates={fixes.fates}
      />
      {shapeTool === "handles" && stage !== null && outlineWork !== null ? (
        <StageOutlineTools
          engine={engine}
          stage={stage}
          work={outlineWork}
          onWork={changeWork}
          onCommit={finishOutline}
          onDiscard={discardOutline}
          onStep={(delta) => (delta === 1 ? stepNextKept() : stepPreviousKept())}
        />
      ) : null}
      {shapeTool !== null && shapeTool !== "handles" && stage !== null && current !== null ? (
        <StageShapeEdit
          key={`${current}:${shapeTool}`}
          engine={engine}
          stage={stage}
          object={current}
          classId={currentFix?.classId ?? null}
          ring={currentRing}
          edited={currentFix !== undefined}
          tool={shapeTool}
          candidates={candidates}
          merging={merging}
          onMerging={setMerging}
          onSave={(geometry) => fixes.change(current, { geometry })}
          {...(canSplit ? { onSplit: splitCurrent } : {})}
          onClose={() => setShaping(null)}
          onStep={(delta) => (delta === 1 ? stepNext() : stepPrevious())}
        />
      ) : null}
      {guided && ready && focus === null && currentItem !== undefined ? (
        <StageGuidedView
          key={currentItem.object}
          engine={engine}
          module={module}
          object={currentItem.object}
          area={currentArea}
          finished={done}
          onFitted={(on) => {
            fitted.current = on;
            keptGoal.current = null;
          }}
        />
      ) : null}
      {focus === null ? (
        <StageSlideMarks
          engine={engine}
          objects={objects}
          decisionOf={(id) => session.decisions.get(id)?.value}
          showScore={
            !scoreHidden && session.style.kind !== "yesno" && session.style.kind !== "blind"
          }
          sample={sample}
          collapsed={collapsed}
          ids={settings.ids}
          added={session.added}
          onWholeSlide={guided ? null : wholeSlide}
        />
      ) : null}
      {coachOn && focus === null ? (
        <StageCoachOnSlide object={current ?? ""} drawn={session.task?.drawn ?? false} />
      ) : null}
      {focus === null || currentItem === undefined || typedCell !== null ? null : (
        <StageFocusCard
          session={session}
          object={currentItem}
          onAnswer={(raw) => answer(currentItem, raw)}
          onShowUi={focus.onShowUi}
          keysLive={ready}
          readOnly={readOnly}
        />
      )}
      {gridOpen && hasCells && ready && focus === null && shapeTool === null ? (
        <StageCellsGrid
          engine={engine}
          session={session}
          saves={saves}
          slideId={slideId}
          current={current}
          lastCell={lastCell}
          fixed={fixes.fixed}
          readOnly={readOnly}
          onMarked={offerUndo}
          onNotNucleus={
            answersOff === undefined && showsClaim(session.style) ? markNotNucleus : undefined
          }
          onPick={pickInStrip}
          onStep={stepTo}
          onClose={() => setGridOpen(false)}
        />
      ) : null}
      {typedCell === null || readOnly || busy || typeBarHidden ? null : (
        <StageCellTypeBar
          engine={engine}
          cell={typedCell}
          chosen={storedType(
            session.style,
            typedCell,
            session.classes,
            session.decisions.get(typedCell.object),
          )}
          onChoose={(option: TypeOption) => decideType(typedCell, option.id)}
          onHide={() => setTypeBarHidden(true)}
        />
      )}
      {answersBelow && ready && !done && currentItem !== undefined ? (
        <StageUnderSlide
          session={session}
          object={currentItem}
          disabled={answersOff !== undefined}
          onAnswer={(raw) => settleOutline(() => answer(currentItem, raw))}
        />
      ) : null}
      {tableOffered && tableOpen ? (
        <Suspense fallback={null}>
          <StageObjectTable
            session={session}
            current={current}
            cutoff={settings.cutoff}
            showScore={!scoreHidden}
            onPick={pick}
          />
        </Suspense>
      ) : null}
      <DockCard section="objects" order={1}>
        <section
          aria-label={t`AI objects`}
          data-testid="stage-review-objects"
          data-ready={ready}
          data-guided={guided}
          data-current={current ?? ""}
          {...studyMarks(session, places)}
          className={guided ? "flex flex-col gap-4" : "flex flex-col gap-2"}
        >
          {guided && done ? (
            <>
              <StageOpinionBack
                session={session}
                pending={pending}
                current={current}
                onBack={backToObjects}
                onJump={(id) => {
                  if (id === "cells") setGridOpen(true);
                  jump(id);
                }}
              />
              <StageGuidedReadyCard
                session={session}
                pending={pending}
                onOpenSubmit={onOpenSubmit}
                submitted={submitted}
                sending={submitBusy}
              />
            </>
          ) : guided && currentItem !== undefined ? (
            <StageGuidedCard
              session={session}
              object={currentItem}
              position={index + 1}
              coach={coachPart}
              stepTip={coachOn ? <StageCoachStepTip onStart={coach.dismiss} /> : null}
              onAnswer={(raw) => answer(currentItem, raw)}
              onJump={(id) => {
                if (id === "cells") setGridOpen(true);
                jump(id);
              }}
              onPrevious={stepPreviousKept}
              onSkip={stepNextKept}
              onNote={() => {
                if (current !== null) onNote?.(current);
              }}
              onAddMissed={
                drawing === undefined || session.task?.display.add_missed === false
                  ? undefined
                  : () => missed.toggle(currentItem.kind)
              }
              addingMissed={missed.on}
              answersOff={answersOff}
              readOnly={readOnly}
              answersBelow={answersBelow}
              fix={fixFor(currentItem)}
            />
          ) : null}
          {shapeTool !== null && current !== null ? (
            <StageShapeEditBar
              object={current}
              tool={shapeTool}
              edited={currentFix !== undefined}
              work={outlineWork}
              drawn={currentItem?.drawn ?? false}
              answered={session.decisions.has(current)}
              canSplit={canSplit}
              merging={(merging.includes(current) ? merging : [current, ...merging]).length}
              crossing={outlineCrossing.length > 0}
              asking={askingToLeave}
              onTool={(tool) =>
                settleOutline(() => {
                  setMerging([]);
                  setShaping({ object: current, tool });
                })
              }
              onRestore={() => {
                dropOutline();
                fixes.restore(current, undefined);
              }}
              onWork={changeWork}
              onCancel={discardOutline}
              onMerge={mergeOnce}
              onDone={shapeTool === "handles" ? finishOutline : () => setShaping(null)}
              onKeepEditing={() => setLeaving(null)}
              onDiscard={() => {
                const go = leaving?.go;
                dropOutline();
                go?.();
              }}
            />
          ) : null}
          {canFix && current !== null && currentFate !== undefined ? (
            <StageShapeFateBar
              object={current}
              line={fateLine(current, currentFate)}
              undoLabel={currentFate.kind === "split" ? t`Undo the split` : t`Undo the merge`}
              onUndo={() => unsplit(currentFate.kind === "split" ? current : currentFate.into)}
            />
          ) : null}
          {orderWait ? (
            <ReviewOrderTabNotice order={orderWait} onRetry={session.retryOrder} />
          ) : null}
          {typedCell !== null && !readOnly && !busy && typeBarHidden ? (
            <ShowTypeBarButton onShow={() => setTypeBarHidden(false)} />
          ) : null}
          <StageAiReading slideId={slideId} resultSetId={resultSetId} objects={objects} />
          {readOnly && answersOff !== undefined ? (
            <p
              data-testid="read-only-note"
              className="m-0 inline-flex items-center gap-2 text-body-sm text-fg-dim"
            >
              {answersOff}
            </p>
          ) : null}
          {!ready && !readOnly && answersOff !== undefined ? (
            <p
              data-testid="answers-off"
              className="m-0 inline-flex items-center gap-2 text-body-sm text-warn"
            >
              {answersOff}
            </p>
          ) : null}
          {recordOf === null ? null : (
            <Suspense fallback={null}>
              <StageModelWarnings resultSetId={recordOf} objects={objects} />
            </Suspense>
          )}
          {learning ? (
            <Suspense fallback={null}>
              <StageLearner
                slideId={slideId}
                taught={taught}
                decided={decided}
                current={current}
                onPick={pick}
                onRetype={retypeSimilar}
              />
            </Suspense>
          ) : null}
          {tableOffered ? (
            <Button
              size="sm"
              className="w-fit"
              variant={tableOpen ? "selected" : "secondary"}
              aria-pressed={tableOpen}
              onClick={() => setTableOpen((open) => !open)}
            >
              {t`Object table`}
            </Button>
          ) : null}
          {!guided && ready ? (
            <StageObjectsPanel
              places={places.zones.length === 0 ? undefined : places}
              answersOff={answersOff}
              readOnly={readOnly}
              session={session}
              current={current}
              onPick={(id) => (id === null ? setCurrent(null) : pick(id))}
              onAnswer={answer}
              onNote={(id) => (decided.has(id) ? onNote?.(id) : onComments(id))}
              onOpenCells={() => setGridOpen(true)}
              cellTyped={typedCell !== null}
              rulers={rulers}
              onRemoveRuler={(ruler) => measurements?.remove(ruler.shapeId)}
            />
          ) : null}
          {recordOf === null ? null : (
            <Suspense fallback={null}>
              <StageAiRecord resultSetId={recordOf} />
            </Suspense>
          )}
          {recordedOpinionReason === undefined ? null : (
            <RecordedOpinion session={session} readOnly={recordedOpinionReason} />
          )}
        </section>
      </DockCard>
    </>
  );
}
