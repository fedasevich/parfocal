import { Trans, useLingui } from "@lingui/react/macro";
import {
  type AnnotationDraft,
  getGetReviewTaskQueryKey,
  type LayerObject,
  type ProjectClass,
  type RemovedObject,
  type SharedLayer,
  useGetMe,
  useListSlideResultSets,
} from "@parfocal/api-client";
import {
  AiResultToggle,
  CheckedCard,
  CheckProgress,
  OriginMark,
  SignOffCard,
} from "@parfocal/ui/components/annotate-task";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Keycap } from "@parfocal/ui/components/keycap";
import { Loader } from "@parfocal/ui/components/loader";
import { ClassSwatch } from "@parfocal/ui/components/marks";
import { Zone } from "@parfocal/ui/components/zone";
import { useBusy } from "@parfocal/ui/hooks/use-busy";
import { useListStop } from "@parfocal/ui/hooks/use-list-stop";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type AiEditBridge,
  type AiEntry,
  type AiState,
  cellsInExtent,
  cellsOf,
  changeOf,
  chipsOf,
  emptyAiHistory,
  forgetAi,
  geometryOf,
  idleAiBridge,
  maxBatchCells,
  narrow,
  originalOf,
  type PickMode,
  pick,
  type Ring,
  readingOrder,
  recordAi,
  redoAi,
  redoOrderAi,
  refuseRedoAi,
  refuseUndoAi,
  retypedLine,
  sameState,
  stateOf,
  stepFrom,
  tagOf,
  undoAi,
  undoOrderAi,
} from "../annotations/ai-edit.ts";
import { AiLayer } from "../annotations/ai-layer.tsx";
import {
  type AnnotateTask,
  aiCheckCounts,
  aiResultViewOf,
  aiWithChecks,
  type CheckedAiObject,
  classCountsOf,
  nextSlideOf,
  originMarkOf,
  runsToAddOf,
  showsSignOff,
  slideStepOf,
  taskProgressOf,
} from "../annotations/annotate-task.ts";
import {
  addRun,
  changeAiBatch,
  checkSlide,
  confirmAi,
  sharedLayerKey,
  signOffSlide,
  slideStatusKey,
  slideStatusQuery,
  uncheckSlide,
  useFullReviewOrder,
  useSharedAiObjects,
  useSharedLayer,
} from "../annotations/annotate-task-api.ts";
import { loadClipper, mapOf } from "../annotations/brush.ts";
import { BrushLayer } from "../annotations/brush-layer.tsx";
import { confirmAction, confirmActions, confirms } from "../annotations/check-state.ts";
import { useClassKeys } from "../annotations/class-keys.ts";
import { editReasonParams, setEditReason } from "../annotations/edit-reason.ts";
import {
  guideAction,
  guidedAvailable,
  guidedToggle,
  guides,
  nextClassOf,
  selectionAfterRowClick,
} from "../annotations/guided-check.ts";
import { keeperOf, mergeRings, partsOf, ringsOfGeometry } from "../annotations/split-merge.ts";
import { interruptMotion } from "../annotations/stage-pointer.ts";
import type { SaveState } from "../annotations/use-saved-annotations.ts";
import { useBindings } from "../keys/personal-keys.ts";
import type { Fired } from "../keys/registry.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";
import { usePeople } from "../screens/people.ts";
import { okData } from "../screens/placeholder.tsx";
import { useRefusals } from "../screens/refusals.ts";
import { ReasonModal } from "../screens/small-modals.tsx";
import { FreshSignInModal } from "../session/fresh-sign-in-modal.tsx";
import { currentPath, needsFreshSignIn, takePendingSigning } from "../session/signature-sign-in.ts";
import { AiObjectRow } from "./ai-object-row.tsx";
import { GuidedCheck } from "./guided-check.tsx";
import { DockCard, useDocked } from "./inspector-slots.tsx";
import { useStageDisplay } from "./stage-display.tsx";
import { guidedZoomLimit, outlineArea, reviewMinSide } from "./stage-geometry.ts";
import { useFinishSlot } from "./stage-notices.tsx";
import { brushDocument } from "./stage-shape-edit.tsx";
import { useScoreHidden } from "./use-score-hidden.ts";
import type { ViewerEngine } from "./viewer-engine.ts";
import { screenToSlide } from "./viewer-engine.ts";

const guideActionList = [guideAction];

const quietBeforeRefreshMs = 400;

type AnnotateTaskPanelProps = {
  engine: ViewerEngine;
  stage: HTMLElement;
  task: AnnotateTask;
  classes: readonly ProjectClass[];
  saveState: SaveState;
  colourOf: (classKey: string | null) => string;
  selecting?: boolean;
  bridge?: RefObject<AiEditBridge>;
  onAdopt?: (records: readonly LayerObject[]) => void;
  onDrop?: (ids: readonly string[]) => void;
  onOpenSlide?: ((slideId: string) => void) | undefined;
  onShowPanel?: (() => void) | undefined;
};

const noSelection: readonly string[] = [];
const noLayer: readonly LayerObject[] = [];
const noAi: readonly CheckedAiObject[] = [];

const kindOfObject = (object: string) => (object.startsWith("T") ? "region" : "cell");
const noPending: ReadonlyMap<string, AiState> = new Map();

export function AnnotateTaskPanel({
  engine,
  stage,
  task,
  classes,
  saveState,
  colourOf,
  selecting = false,
  bridge,
  onAdopt,
  onDrop,
  onOpenSlide,
  onShowPanel,
}: AnnotateTaskPanelProps) {
  const { t } = useLingui();
  const scoreHidden = useScoreHidden();
  const { refusalOf, sentenceOf } = useRefusals();
  const showPanel = useRef(onShowPanel);
  showPanel.current = onShowPanel;
  const docked = useDocked();
  const finishSlot = useFinishSlot();
  const { taskId, slideId, focusObject } = task;
  const outlineOpacity = useStageDisplay(taskId).opacity / 100;
  const queryClient = useQueryClient();
  const signedIn = okData(useGetMe().data);
  const me = signedIn?.user_id ?? null;
  const personOf = usePeople();
  const layerQuery = useSharedLayer(taskId, slideId);
  const layer = okData(layerQuery.data)?.objects ?? noLayer;
  const aiQuery = useSharedAiObjects(taskId, slideId, task.resultSetId !== null);
  const aiList = okData(aiQuery.data);
  const loaded = layerQuery.isSuccess && (task.resultSetId === null || aiQuery.isSuccess);
  const statusQueries = useQueries({
    queries: task.slideIds.map((id) => slideStatusQuery(taskId, id)),
  });
  const statuses = statusQueries.map((query) => okData(query.data));
  const status = statuses[task.slideIds.indexOf(slideId)];
  const [aiHidden, setAiHidden] = useState(false);
  const [selection, setSelection] = useState<readonly string[]>(noSelection);
  const selected = selection.length === 1 ? (selection[0] ?? null) : null;
  const setSelected = useCallback(
    (next: string | null | ((now: string | null) => string | null)) =>
      setSelection((now) => {
        const one = now.length === 1 ? (now[0] ?? null) : null;
        const picked = typeof next === "function" ? next(one) : next;
        return picked === null ? noSelection : [picked];
      }),
    [],
  );
  const [pending, setPending] = useState(noPending);
  const [aiHistory, setAiHistory] = useState(emptyAiHistory);
  const [notice, setNotice] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [guided, setGuided] = useState(false);
  const [addingRun, setAddingRun] = useState<string | null>(null);
  const [correctedOn, setCorrectedOn] = useState<string | null>(null);
  const slideKey = `${taskId}/${slideId}`;
  const correcting = correctedOn === slideKey;
  const [askingReason, setAskingReason] = useState(false);
  const [splitting, setSplitting] = useState<string | null>(null);
  const madeParts = useRef(new WeakMap<AiEntry, readonly RemovedObject[]>());
  const serverSide = useRef({ onAdopt, onDrop });
  serverSide.current = { onAdopt, onDrop };

  const refetchLayer = layerQuery.refetch;
  const lastSave = useRef(saveState);
  useEffect(() => {
    if (lastSave.current !== saveState && saveState === "saved") void refetchLayer();
    lastSave.current = saveState;
  }, [saveState, refetchLayer]);

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: sharedLayerKey(taskId, slideId) }),
      queryClient.invalidateQueries({ queryKey: getGetReviewTaskQueryKey(taskId) }),
      ...task.slideIds.map((id) =>
        queryClient.invalidateQueries({
          queryKey: slideStatusKey(taskId, id),
        }),
      ),
    ]);
  }, [queryClient, taskId, slideId, task.slideIds]);

  const keepSaved = useCallback(
    (saved: readonly LayerObject[]) =>
      queryClient.setQueryData<{ data: SharedLayer }>(sharedLayerKey(taskId, slideId), (old) => {
        if (old === undefined) return old;
        const fresh = new Map(saved.map((item) => [item.id, item]));
        const kept = old.data.objects.map((item) => fresh.get(item.id) ?? item);
        const known = new Set(kept.map((item) => item.id));
        const added = saved.filter((item) => !known.has(item.id));
        return { ...old, data: { ...old.data, objects: [...kept, ...added] } };
      }),
    [queryClient, taskId, slideId],
  );

  const refreshTimer = useRef<number | undefined>(undefined);
  const refreshSoon = useCallback(() => {
    window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => void refresh(), quietBeforeRefreshMs);
  }, [refresh]);

  const keepNewest = useCallback(
    (saved: readonly LayerObject[]) => {
      const queryKey = sharedLayerKey(taskId, slideId);
      if (queryClient.isFetching({ queryKey }) > 0) {
        void queryClient.cancelQueries({ queryKey });
        refreshSoon();
      }
      keepSaved(saved);
    },
    [queryClient, taskId, slideId, keepSaved, refreshSoon],
  );

  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const working = useRef(false);
  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      if (working.current) return;
      working.current = true;
      setRefusal(null);
      try {
        await sending.current;
        await action();
      } catch (error) {
        setRefusal(refusalOf(error));
      }
      try {
        await refresh();
      } finally {
        working.current = false;
      }
    },
    [refresh, refusalOf],
  );

  useEffect(() => {
    if (correctedOn !== slideKey) setEditReason(null);
  }, [correctedOn, slideKey]);
  useEffect(() => () => setEditReason(null), []);

  const resumedSignOff = useRef(false);
  const [confirmingSignOff, setConfirmingSignOff] = useState(false);
  const [signingOff, runSignOff] = useBusy();
  const signOff = useCallback(
    () =>
      void runSignOff(() =>
        run(async () => {
          try {
            await signOffSlide(taskId, slideId);
          } catch (error) {
            if (!needsFreshSignIn(error) || resumedSignOff.current) throw error;
            setConfirmingSignOff(true);
          }
        }),
      ),
    [run, runSignOff, taskId, slideId],
  );
  const resumeSignOff = useRef(signOff);
  resumeSignOff.current = signOff;
  useEffect(() => {
    if (!takePendingSigning(currentPath())) return;
    resumedSignOff.current = true;
    resumeSignOff.current();
  }, []);

  const setsQuery = useListSlideResultSets(slideId);
  const newRuns = runsToAddOf(okData(setsQuery.data) ?? [], task);
  const addingSet = newRuns.find((set) => set.id === addingRun);

  const orderQuery = useFullReviewOrder(taskId, slideId, guided && task.resultSetId !== null);
  const stored = orderQuery.data?.data;
  const storedOrder =
    stored === undefined || stored.objects.length === 0
      ? null
      : stored.objects.map((item) => item.object);
  const view = aiResultViewOf(task.resultSetId, aiList?.result_name ?? null, aiHidden);
  const aiObjects = aiList?.objects;
  const ai = useMemo(() => aiWithChecks(aiObjects ?? [], layer), [aiObjects, layer]);
  const aiChecks = useMemo(() => new Map(ai.map((item) => [item.object, item.check])), [ai]);
  const shownAi = view.shown ? ai : noAi;
  const drawn = layer.filter((item) => item.source === null && item.deleted_at === null);
  const selectedAi = shownAi.find((object) => object.object === selected);
  const cells = useMemo(() => cellsOf(shownAi, pending), [shownAi, pending]);
  const step = slideStepOf(status, me);
  const lookOnly = task.readOnly === true;
  const canCorrect = step === "signed-off" && task.owner && !lookOnly;
  const locked = lookOnly || (step === "signed-off" && !correcting);
  const counts = aiCheckCounts(ai);
  const classCounts = classCountsOf(classes, [
    ...drawn,
    ...shownAi
      .filter((object) => object.check !== "deleted")
      .map((object) => ({ class_id: object.copy?.class_id ?? object.class_id })),
  ]);
  const progress = taskProgressOf(statuses, me);
  const nothingToMark = loaded && drawn.length === 0 && ai.length === 0;

  const versions = useRef(new Map<string, number>());
  const confirming = useRef(new Set<string>());
  const confirmSelected = useCallback(() => {
    if (selectedAi === undefined || selectedAi.check !== "unchecked" || locked) return;
    const { object, geometry } = selectedAi;
    if (working.current || confirming.current.has(object)) return;
    if (guided) interruptMotion(engine);
    confirming.current.add(object);
    setRefusal(null);
    sending.current = sending.current.then(async () => {
      try {
        const { data } = await confirmAi(taskId, slideId, object, { geometry });
        versions.current.set(object, data.version);
        keepNewest([data]);
      } catch (error) {
        setRefusal(refusalOf(error));
      }
      confirming.current.delete(object);
      refreshSoon();
    });
  }, [selectedAi, locked, guided, engine, taskId, slideId, keepNewest, refreshSoon, refusalOf]);
  const latestConfirm = useRef(confirmSelected);
  latestConfirm.current = confirmSelected;
  const confirmBindings = useBindings(["annotate"], confirmActions);
  const onConfirmKey = useCallback((fired: Fired) => {
    if (!confirms(fired)) return;
    showPanel.current?.();
    latestConfirm.current();
  }, []);
  useHotkeys(confirmBindings, onConfirmKey);

  const latestCanGuide = useRef(false);
  latestCanGuide.current = guidedAvailable(view.shown, ai.length, locked);
  const guideBindings = useBindings(["annotate"], guideActionList);
  const toggleGuide = useCallback(() => {
    if (latestCanGuide.current) showPanel.current?.();
    setGuided((on) => guidedToggle(on, latestCanGuide.current));
  }, []);
  const onGuideKey = useCallback(
    (fired: Fired) => {
      if (guides(fired)) toggleGuide();
    },
    [toggleGuide],
  );
  useHotkeys(guideBindings, onGuideKey);

  for (const cell of cells) {
    const known = versions.current.get(cell.object) ?? 0;
    if (cell.version !== null && cell.version > known) {
      versions.current.set(cell.object, cell.version);
    }
  }
  const live = useRef({ cells, selection, aiHistory, locked, lookOnly });
  live.current = { cells, selection, aiHistory, locked, lookOnly };

  const send = useCallback(
    (
      states: readonly AiState[],
      parts: {
        readonly added?: readonly AnnotationDraft[];
        readonly removed?: () => readonly RemovedObject[];
        readonly onRefused?: () => void;
      } = {},
    ): Promise<readonly LayerObject[] | null> => {
      setRefusal(null);
      setPending((now) => {
        const next = new Map(now);
        for (const state of states) next.set(state.object, state);
        return next;
      });
      const settle = () =>
        setPending((now) => {
          const next = new Map(now);
          for (const state of states) {
            if (next.get(state.object) === state) next.delete(state.object);
          }
          return next;
        });
      const work = sending.current.then(async () => {
        const removed = parts.removed?.();
        try {
          const answer = await changeAiBatch(
            taskId,
            slideId,
            states.map((state) => changeOf(state, versions.current.get(state.object) ?? null)),
            {
              ...(parts.added === undefined ? {} : { added: [...parts.added] }),
              ...(removed === undefined ? {} : { removed: [...removed] }),
            },
          );
          const saved = answer.data.objects;
          for (const item of saved) {
            if (item.source !== null) versions.current.set(item.source, item.version);
          }
          const added = answer.data.added ?? [];
          keepNewest([...saved, ...added]);
          if (added.length > 0) serverSide.current.onAdopt?.(added);
          if (removed !== undefined && removed.length > 0)
            serverSide.current.onDrop?.(removed.map((item) => item.id));
          settle();
          return added;
        } catch (error) {
          setRefusal(refusalOf(error));
          setNotice(null);
          settle();
          parts.onRefused?.();
          versions.current.clear();
          await refresh();
          return null;
        }
      });
      sending.current = work;
      return work;
    },
    [taskId, slideId, keepNewest, refresh, refusalOf],
  );

  const edit = useCallback(
    (after: readonly AiState[], label: string, line?: (count: number) => string) => {
      const now = live.current;
      if (now.locked) {
        setRefusal(sentenceOf(now.lookOnly ? "not-assigned" : "slide-signed-off"));
        return;
      }
      const byId = new Map(now.cells.map((cell) => [cell.object, cell]));
      const changed = after.filter((state) => {
        const cell = byId.get(state.object);
        return cell !== undefined && !sameState(cell, state);
      });
      if (changed.length === 0) return;
      const before = changed.flatMap((state) => {
        const cell = byId.get(state.object);
        return cell === undefined ? [] : [stateOf(cell)];
      });
      const entry: AiEntry = { label, before, after: changed };
      setAiHistory((history) => recordAi(history, entry));
      setNotice(line === undefined ? null : line(changed.length));
      void send(changed, {
        onRefused: () => setAiHistory((history) => forgetAi(history, entry)),
      });
    },
    [send, sentenceOf],
  );

  const selectedCells = useCallback(() => {
    const chosen = new Set(live.current.selection);
    return live.current.cells.filter((cell) => chosen.has(cell.object));
  }, []);

  const retype = useCallback(
    (classId: string) => {
      const target = classes.find((item) => item.id === classId);
      const picked = selectedCells().filter((cell) => !cell.deleted);
      if (target === undefined || picked.length === 0) return;
      edit(
        picked.map((cell) => ({ ...stateOf(cell), classId })),
        "Retype",
        (count) => retypedLine(count, target.name),
      );
    },
    [classes, edit, selectedCells],
  );
  const retypeSlot = useCallback(
    (slot: number) => {
      const picked = classes[slot - 1];
      if (picked === undefined) return;
      showPanel.current?.();
      retype(picked.id);
    },
    [classes, retype],
  );
  useClassKeys(retypeSlot, selecting && selection.length > 0 && !guided);

  const deleteSelection = useCallback(() => {
    const picked = selectedCells().filter((cell) => !cell.deleted);
    if (picked.length === 0) return;
    edit(
      picked.map((cell) => ({ ...stateOf(cell), deleted: true })),
      "Delete",
      (count) => (count === 1 ? "1 cell deleted" : `${count} cells deleted`),
    );
    if (!live.current.locked) setSelection(noSelection);
  }, [edit, selectedCells]);

  const reshape = useCallback(
    (object: string, ring: Ring) => {
      const cell = live.current.cells.find((item) => item.object === object);
      if (cell !== undefined) edit([{ ...stateOf(cell), ring }], "Reshape");
    },
    [edit],
  );

  const pickedRegions = useCallback(() => {
    const picked = selectedCells().filter((cell) => !cell.deleted);
    const kinds = new Set(picked.map((cell) => kindOfObject(cell.object)));
    return kinds.size === 1 ? picked : [];
  }, [selectedCells]);

  const splitCell = useCallback(
    (object: string, parts: readonly Ring[]) => {
      const now = live.current;
      const cell = now.cells.find((item) => item.object === object);
      const [kept, ...rest] = parts;
      if (cell === undefined || kept === undefined || rest.length === 0) return;
      if (now.locked) {
        setRefusal(sentenceOf(now.lookOnly ? "not-assigned" : "slide-signed-off"));
        return;
      }
      const added: AnnotationDraft[] = rest.map((ring) => ({
        kind: kindOfObject(object),
        geometry: geometryOf(ring),
        class_id: cell.classId,
      }));
      const entry: AiEntry = {
        label: "Split",
        before: [stateOf(cell)],
        after: [{ ...stateOf(cell), ring: kept }],
        added,
      };
      setAiHistory((history) => recordAi(history, entry));
      setNotice(`${object} is split into ${parts.length} parts`);
      void send(entry.after, {
        added,
        onRefused: () => setAiHistory((history) => forgetAi(history, entry)),
      }).then((made) => {
        if (made !== null) madeParts.current.set(entry, made);
      });
    },
    [send, sentenceOf],
  );

  const merging = useRef(false);
  const mergeSelected = useCallback(async () => {
    if (merging.current) return;
    merging.current = true;
    const picked = pickedRegions();
    const keeper = keeperOf(picked.map((cell) => cell.object));
    const clipped = await loadClipper().then(
      () => true,
      () => false,
    );
    merging.current = false;
    if (!clipped) {
      setRefusal("The objects could not be merged. Nothing was changed.");
      return;
    }
    const ring = picked.length < 2 ? null : mergeRings(picked.map((cell) => cell.ring));
    if (ring === null || keeper === null) {
      setRefusal("Only objects of one kind that touch or overlap can be merged.");
      return;
    }
    edit(
      picked.map((cell) =>
        cell.object === keeper ? { ...stateOf(cell), ring } : { ...stateOf(cell), deleted: true },
      ),
      "Merge",
      (count) => `${count} objects merged into ${keeper}`,
    );
    setSelection([keeper]);
  }, [edit, pickedRegions]);

  const chosenRegions = cells.filter((cell) => selection.includes(cell.object) && !cell.deleted);
  const regionCount = chosenRegions.length;
  const soleRegion = regionCount === 1 && selection.length === 1 ? chosenRegions[0] : undefined;
  const splitCellNow =
    splitting === null || locked ? undefined : cells.find((cell) => cell.object === splitting);
  const splitRing = splitCellNow?.ring;
  const splitDocument = useMemo(
    () => (splitRing === undefined || splitRing.length < 3 ? null : brushDocument(splitRing)),
    [splitRing],
  );

  const restoreSelection = useCallback(() => {
    const picked = selectedCells().filter((cell) => cell.edited);
    edit(picked.map(originalOf), "Restore the AI original", () => "The AI original is back");
  }, [edit, selectedCells]);

  const pickCells = useCallback((ids: readonly string[], mode: PickMode) => {
    setNotice(null);
    setSelection((now) => {
      const next = pick(now, ids, mode);
      return next.length === 0 ? noSelection : next;
    });
  }, []);

  const order = useMemo(() => readingOrder(cells), [cells]);
  const stepCell = useCallback(
    (delta: 1 | -1) => {
      const now = live.current.selection;
      const next = stepFrom(order, now.length === 1 ? (now[0] ?? null) : null, delta);
      if (next === null) return;
      setSelection([next]);
      const cell = live.current.cells.find((item) => item.object === next);
      if (cell === undefined) return;
      const bounds = stage.getBoundingClientRect();
      const camera = engine.getCamera();
      const corner = screenToSlide(camera, bounds, bounds.left, bounds.top);
      const far = screenToSlide(camera, bounds, bounds.right, bounds.bottom);
      const inView =
        cell.centre.x > corner.x &&
        cell.centre.x < far.x &&
        cell.centre.y > corner.y &&
        cell.centre.y < far.y;
      if (inView) return;
      const width = far.x - corner.x;
      const height = far.y - corner.y;
      void engine.flyToArea({
        x: cell.centre.x - width / 2,
        y: cell.centre.y - height / 2,
        width,
        height,
      });
    },
    [order, engine, stage],
  );

  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (focusObject === undefined || focused.current === focusObject) return;
    const cell = cells.find((item) => item.object === focusObject);
    if (cell === undefined) return;
    focused.current = focusObject;
    setSelection([focusObject]);
    showPanel.current?.();
    const area = outlineArea([...cell.bounds], reviewMinSide);
    if (area !== null) void engine.flyToArea(area, guidedZoomLimit);
  }, [focusObject, cells, engine]);

  const replay = useCallback(
    (
      states: readonly AiState[],
      label: string,
      parts: Parameters<typeof send>[1] = {},
    ): Promise<readonly LayerObject[] | null> => {
      setNotice(label);
      return send(states, parts);
    },
    [send],
  );
  const undoAiEdit = useCallback(() => {
    const done = undoAi(live.current.aiHistory);
    if (done === null || live.current.locked) return false;
    setAiHistory(done.history);
    const { entry } = done;
    void replay(entry.before, `Undid ${entry.label.toLowerCase()}`, {
      removed: () => madeParts.current.get(entry) ?? [],
      onRefused: () => setAiHistory((history) => refuseUndoAi(history, entry)),
    });
    return true;
  }, [replay]);
  const redoAiEdit = useCallback(() => {
    const done = redoAi(live.current.aiHistory);
    if (done === null || live.current.locked) return false;
    setAiHistory(done.history);
    const { entry } = done;
    void replay(entry.after, `Redid ${entry.label.toLowerCase()}`, {
      added: entry.added ?? [],
      onRefused: () => setAiHistory((history) => refuseRedoAi(history, entry)),
    }).then((made) => {
      if (made !== null && entry.added !== undefined) madeParts.current.set(entry, made);
    });
    return true;
  }, [replay]);

  const aiShown = view.shown;
  const objectStop = useListStop<HTMLUListElement>();
  useEffect(() => {
    if (bridge === undefined) return;
    bridge.current = {
      marquee: (area, additive) => {
        if (!aiShown) return;
        pickCells(cellsInExtent(live.current.cells, area), additive ? "add" : "replace");
      },
      undo: undoAiEdit,
      redo: redoAiEdit,
      undoOrder: () => undoOrderAi(live.current.aiHistory),
      redoOrder: () => redoOrderAi(live.current.aiHistory),
    };
    return () => {
      bridge.current = { ...idleAiBridge };
    };
  }, [bridge, aiShown, pickCells, undoAiEdit, redoAiEdit]);

  const chips = chipsOf(cells, selection, classes);
  const nameOfClass = (classId: string | null) =>
    classes.find((item) => item.id === classId)?.name ?? "No type";
  const soleCell = selected === null ? undefined : cells.find((cell) => cell.object === selected);
  const soleTag =
    soleCell === undefined
      ? null
      : tagOf(
          soleCell,
          nameOfClass,
          selectedAi?.copy === undefined
            ? null
            : (personOf(originMarkOf(selectedAi.copy).authorId)?.initials ?? null),
          scoreHidden,
        );
  const pickRow = useCallback(
    (object: string) => setSelected((now) => selectionAfterRowClick(guided, now, object)),
    [guided, setSelected],
  );
  const checkOf = useCallback(
    (object: string) => {
      const waiting = pending.get(object);
      if (waiting !== undefined) return waiting.deleted ? "deleted" : "edited";
      return aiChecks.get(object) ?? "unchecked";
    },
    [pending, aiChecks],
  );

  const reclassSelected = () => {
    if (soleCell === undefined) return;
    const classId = nextClassOf(
      classes.map((item) => item.id),
      soleCell.classId,
    );
    if (classId !== null) retype(classId);
  };

  const deleteSelected = deleteSelection;
  const guidedObjectWaits = () =>
    !working.current &&
    selectedAi?.check === "unchecked" &&
    !confirming.current.has(selectedAi.object);

  const addRunNow = (resultSetId: string, reason?: string) =>
    void run(() => addRun(taskId, slideId, resultSetId, reason ?? editReasonParams()?.reason));

  const next = onOpenSlide === undefined ? null : nextSlideOf(task.slideIds, slideId, statuses, me);
  const summary = nothingToMark
    ? "You marked this slide as having nothing to mark. Colleagues see it as checked."
    : `${counts.confirmed + counts.edited + counts.deleted} of ${counts.total} AI objects checked. The layer has ${drawn.length} drawn by hand.`;
  const markChecked =
    step === "open" && !lookOnly ? (
      <Button
        variant="primary"
        data-testid="mark-slide-checked"
        disabled={!loaded}
        onClick={() =>
          void run(() =>
            checkSlide(taskId, slideId, nothingToMark ? { nothing_to_mark: true } : {}),
          )
        }
      >
        {nothingToMark ? t`Nothing to mark` : t`Mark slide checked`}
      </Button>
    ) : null;

  return (
    <>
      {finishSlot !== null && markChecked !== null ? createPortal(markChecked, finishSlot) : null}
      {view.shown ? (
        <AiLayer
          engine={engine}
          stage={stage}
          cells={cells}
          checkOf={checkOf}
          selection={selection}
          selecting={selecting && !guided && splitting === null}
          locked={locked}
          tag={soleTag}
          colourOf={colourOf}
          onPick={pickCells}
          onReshape={reshape}
          onDelete={deleteSelection}
          onStep={stepCell}
          opacity={outlineOpacity}
        />
      ) : null}
      {splitCellNow !== undefined && splitDocument !== null ? (
        <BrushLayer
          engine={engine}
          stage={stage}
          active
          cut
          document={splitDocument}
          classKey={null}
          colour="var(--accent)"
          onApply={(next) => {
            const shape = mapOf(next, null);
            const parts = shape === null ? [] : partsOf(ringsOfGeometry(shape));
            if (parts.length < 2) return;
            setSplitting(null);
            splitCell(splitCellNow.object, parts);
          }}
        />
      ) : null}
      <DockCard section="objects" order={0}>
        <Zone
          dense
          aria-label={t`Annotate task`}
          data-testid="annotate-task-panel"
          data-step={step}
          data-ai={view.shown ? "shown" : view.available ? "hidden" : "none"}
          className={
            docked ? undefined : "absolute top-4 left-16 max-h-[calc(100%-48px)] w-80 overflow-auto"
          }
        >
          <p className="m-0 text-body-sm text-fg-dim" data-testid="task-progress">
            {progress.line}
          </p>
          {status && (step === "signed-off" || (!lookOnly && showsSignOff(status, task.owner))) ? (
            <SignOffCard
              className="w-auto"
              openThreads={status.open_threads}
              signedOff={step === "signed-off"}
              experts={status.experts.map((expert) => ({
                person: personOf(expert.user_id) ?? {
                  initials: "?",
                  name: t`Expert`,
                  color: "var(--fg-dim)",
                },
                checked: expert.checked_at !== null,
                sub: expert.nothing_to_mark ? t`Nothing to mark` : t`Checked`,
              }))}
              signingOff={signingOff}
              onSignOff={signOff}
            />
          ) : null}
          {confirmingSignOff ? (
            <FreshSignInModal
              email={signedIn?.email ?? ""}
              onClose={() => setConfirmingSignOff(false)}
              onConfirmed={() => {
                setConfirmingSignOff(false);
                resumedSignOff.current = true;
                resumeSignOff.current();
              }}
            />
          ) : null}
          {canCorrect && !correcting ? (
            <Button size="sm" data-testid="correct-slide" onClick={() => setAskingReason(true)}>
              <Trans>Correct this slide</Trans>
            </Button>
          ) : null}
          {correcting ? (
            <p className="m-0 text-body-sm text-fg-dim" data-testid="correcting-note">
              <Trans>Changes to this signed-off slide are listed with your reason.</Trans>
            </p>
          ) : null}
          {askingReason ? (
            <ReasonModal
              title={t`Correct a signed-off slide`}
              subtitle={t`This slide is signed off`}
              whatLabel={t`What changes`}
              what={t`You change objects on the signed-off layer`}
              label={t`Reason`}
              placeholder={t`For example, a cell was marked on the wrong class`}
              help={t`The reason goes into the history of the layer.`}
              hint={t`Every change you make now is listed with the evaluation.`}
              primary={t`Start correcting`}
              tooShort={t`Give a reason of at least 10 characters.`}
              onClose={() => setAskingReason(false)}
              onSubmit={(reason) => {
                setAskingReason(false);
                setEditReason(reason);
                setCorrectedOn(slideKey);
              }}
            />
          ) : null}
          {step !== "open" ? (
            <CheckedCard
              nothingToMark={
                status?.experts.find((expert) => expert.user_id === me)?.nothing_to_mark ?? false
              }
              summary={summary}
              {...(locked ? {} : { onUndo: () => void run(() => uncheckSlide(taskId, slideId)) })}
              {...(next === null || onOpenSlide === undefined
                ? {}
                : { onNext: () => onOpenSlide(next) })}
            />
          ) : null}
          {view.available ? (
            <AiResultToggle
              checked={view.shown}
              onCheckedChange={(on) => setAiHidden(!on)}
              resultName={aiList?.result_name ?? t`AI result`}
              count={ai.length}
            />
          ) : (
            <p className="m-0 text-body-sm text-fg-dim" data-testid="no-result-set">
              <Trans>{view.label}. Draw the objects by hand.</Trans>
            </p>
          )}
          {view.available && ai.length > 0 ? (
            <CheckProgress counts={counts} scope="AI objects" />
          ) : null}
          <ul
            aria-label={t`Counts per class`}
            className="m-0 grid list-none gap-1 p-0 text-body-sm"
          >
            {classCounts.map((item) => (
              <li key={item.id} className="flex items-center gap-2" data-testid="class-count">
                <ClassSwatch color={colourOf(item.id)} />
                {item.name}
                <span className="ml-auto font-mono text-fg-dim">{item.count}</span>
              </li>
            ))}
          </ul>
          <ul
            {...objectStop}
            aria-label={t`Objects`}
            className="m-0 grid max-h-64 list-none gap-0.5 overflow-auto p-0"
          >
            {shownAi.map((object) => (
              <AiObjectRow
                key={object.object}
                object={object}
                pressed={object.object === selected}
                author={
                  object.copy === undefined
                    ? undefined
                    : personOf(originMarkOf(object.copy).authorId)
                }
                onPick={pickRow}
              />
            ))}
            {drawn.map((object) => (
              <li
                key={object.id}
                data-testid="task-object"
                data-origin={object.origin}
                className="flex items-center gap-2 px-1.5 py-1 text-body-sm"
              >
                <span className="w-9 shrink-0 font-mono">{object.code}</span>
                <OriginMark origin="human" author={personOf(originMarkOf(object).authorId)} />
              </li>
            ))}
          </ul>
          {guidedAvailable(view.shown, ai.length, locked) ? (
            guided ? (
              orderQuery.isPending ? (
                <div data-testid="guided-loading">
                  <Loader label={t`Loading the check order`} />
                </div>
              ) : (
                <GuidedCheck
                  engine={engine}
                  objects={ai}
                  storedOrder={storedOrder}
                  locked={locked}
                  canReclass={classes.length > 1}
                  onCurrent={setSelected}
                  onConfirm={confirmSelected}
                  onDelete={() => {
                    if (guidedObjectWaits()) deleteSelected();
                  }}
                  onReclass={() => {
                    if (guidedObjectWaits()) reclassSelected();
                  }}
                  onLeave={toggleGuide}
                />
              )
            ) : (
              <Button size="sm" onClick={toggleGuide}>
                <Trans>Guided check</Trans> <Keycap action={guideAction} keys="⇧G" size="sm" />
              </Button>
            )
          ) : null}
          {selection.length > 0 ? (
            <fieldset
              aria-label={t`Selected cells`}
              data-testid="ai-selection"
              data-count={selection.length}
              className="m-0 grid min-w-0 gap-1.5 rounded-md border border-line p-2 text-body-sm"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {chips.map((chip) => (
                  <Button
                    key={chip.classId ?? "none"}
                    size="xs"
                    data-testid="type-chip"
                    title={t`Click keeps only this type. Shift and click drops it.`}
                    onClick={(event) =>
                      setSelection(narrow(cells, selection, chip.classId, !event.shiftKey, classes))
                    }
                  >
                    <ClassSwatch color={colourOf(chip.classId)} />
                    {chip.name} {chip.count}
                  </Button>
                ))}
              </div>
              <p className="m-0 text-fg-dim" data-testid="ai-selection-hint">
                {lookOnly
                  ? t`You can look at this layer but not change it.`
                  : locked
                    ? t`This slide is signed off and its layer is locked.`
                    : selection.length >= maxBatchCells
                      ? t`One change takes at most 5,000 cells. Keys 1 to 9 retype them, X deletes them.`
                      : t`Keys 1 to 9 retype the selection, X deletes it, J goes to the next cell.`}
              </p>
              {!locked && selectedCells().some((cell) => cell.edited) ? (
                <Button size="sm" data-testid="ai-restore" onClick={restoreSelection}>
                  <Trans>Restore the AI original</Trans>
                </Button>
              ) : null}
            </fieldset>
          ) : null}
          {notice ? (
            <p
              role="status"
              data-testid="ai-notice"
              className="m-0 flex items-center gap-2 text-body-sm"
            >
              {notice}
              {aiHistory.cursor > 0 && !locked ? (
                <Button size="sm" onClick={undoAiEdit}>
                  <Trans>Undo</Trans>
                </Button>
              ) : null}
            </p>
          ) : null}
          {!locked && (soleRegion !== undefined || regionCount >= 2) ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="split-merge">
              {soleRegion !== undefined ? (
                <Button
                  size="sm"
                  variant={splitting === null ? "secondary" : "primary"}
                  aria-pressed={splitting !== null}
                  onClick={() => setSplitting((now) => (now === null ? soleRegion.object : null))}
                >
                  {splitting === null ? t`Split` : t`Cancel the split`}
                </Button>
              ) : null}
              {regionCount >= 2 ? (
                <Button size="sm" variant="secondary" onClick={() => void mergeSelected()}>
                  {t`Merge ${regionCount} objects`}
                </Button>
              ) : null}
              {splitting !== null ? (
                <span className="text-body-sm text-fg-dim">
                  {t`Draw a line across ${splitting} to split it into parts.`}
                </span>
              ) : null}
            </div>
          ) : null}
          {selectedAi && !locked ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={selectedAi.check !== "unchecked"}
                onClick={confirmSelected}
              >
                <Trans>Confirm {selectedAi.object}</Trans>{" "}
                <Keycap action={confirmAction} keys="D" size="sm" />
              </Button>
              <Button size="sm" disabled={selectedAi.check === "deleted"} onClick={deleteSelected}>
                <Trans>Delete {selectedAi.object}</Trans>
              </Button>
            </div>
          ) : null}
          {newRuns.length > 0 && !lookOnly && (!locked || task.owner) ? (
            <ul aria-label={t`Runs to add`} className="m-0 grid list-none gap-1 p-0">
              {newRuns.map((set) => (
                <li key={set.id}>
                  <Button
                    size="sm"
                    data-testid="add-run"
                    onClick={() => (locked ? setAddingRun(set.id) : addRunNow(set.id))}
                  >
                    <Trans>Add the run {set.name}</Trans>
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {addingSet ? (
            <ReasonModal
              title={t`Add a run to a signed-off slide`}
              subtitle={t`This slide is signed off`}
              whatLabel={t`What changes`}
              what={t`The run ${addingSet.name} joins this slide`}
              label={t`Reason`}
              placeholder={t`For example, a newer model run finished`}
              help={t`The reason goes into the history of the layer.`}
              hint={t`The change is listed with the evaluation.`}
              primary={t`Add the run`}
              tooShort={t`Give a reason of at least 10 characters.`}
              onClose={() => setAddingRun(null)}
              onSubmit={(reason) => {
                setAddingRun(null);
                addRunNow(addingSet.id, reason);
              }}
            />
          ) : null}
          {aiQuery.isError ? (
            <InlineError>
              <Trans>The AI result did not load. Reload the slide to try again.</Trans>
            </InlineError>
          ) : null}
          {refusal ? <InlineError>{refusal}</InlineError> : null}
          {finishSlot === null ? markChecked : null}
        </Zone>
      </DockCard>
    </>
  );
}
