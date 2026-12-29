import { useLingui } from "@lingui/react/macro";
import {
  type AnnotationDraft,
  ApiError,
  getGetReviewedLayerQueryKey,
  getGetReviewedLayerQueryOptions,
  getListReviewObjectsQueryKey,
  listAnnotations,
  useGetMe,
} from "@parfocal/api-client";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRoomEvents } from "../presence/use-room-presence.ts";
import { okData } from "../screens/placeholder.tsx";
import { askedAhead } from "../session/ask-ahead.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { readSharedLayer, sharedLayerKey } from "./annotate-task-api.ts";
import { adoptTheirs } from "./conflicts.ts";
import { deleteMarker, dropMarker } from "./count-markers.ts";
import {
  type AnnotationDocument,
  addShape,
  addShapes,
  createDocument,
  withoutUnseen,
} from "./document.ts";
import type { SavedCodes } from "./drawn-object-ids.ts";
import { earlyKeys, takeEarly } from "./early-reads.ts";
import { createGroupSaves } from "./group-saves.ts";
import {
  canRedo,
  canUndo,
  carryServerChanges,
  createHistory,
  type EntryId,
  fold,
  type History,
  record,
  redo,
  redoOrder,
  undo,
  undoOrder,
} from "./history.ts";
import { intoGroup, skippedTarget } from "./layers.ts";
import { applyLiveChanges } from "./live-apply.ts";
import {
  type ChangeSummary,
  createLiveBatch,
  type LayerRecord,
  type LiveChange,
  summarise,
} from "./live-batch.ts";
import type { Point } from "./polygon-draft.ts";
import {
  type Choice,
  type Conflict,
  createSaveQueue,
  type QueuePhase,
  type Remote,
} from "./save-queue.ts";
import {
  annotationTransport,
  reviewTaskTransport,
  sharedLayerTransport,
} from "./save-transport.ts";
import {
  layerGroupsOf,
  readLayerGroups,
  versionOfGroups,
  withSavedGroups,
  writeLayerGroups,
} from "./saved-groups.ts";
import { draftOf, inDrawnOrder, sameBody, shapeOf } from "./saved-shapes.ts";
import type { GroupId, Shape, ShapeId } from "./shapes.ts";
import { tellAfterLeaving, warnWhileUnsaved } from "./unsaved-warning.ts";

export type SaveState = QueuePhase;

export type LiveGuard = {
  readonly busy: () => boolean;
  readonly pressing?: () => boolean;
  readonly shapeIds: () => ReadonlySet<ShapeId>;
};

export const idleGuard: LiveGuard = { busy: () => false, shapeIds: () => new Set() };

export const layerChangedEvent = "layer.object-changed";

export type SaveConflict = Conflict<AnnotationDraft>;

export type SkippedTarget = { readonly name: string; readonly reason: "hidden" | "locked" };

const groupRetryMs = 4000;

export const loadRetryMs = 3000;

const refusedStatus = (error: unknown): number | null =>
  error instanceof ApiError && error.status >= 400 && error.status < 500 ? error.status : null;

export const groupSaveDelayMs = 400;

const restingPhases: readonly QueuePhase[] = ["idle", "saved"];

export type SavedAnnotations = {
  readonly document: AnnotationDocument;
  readonly codes: SavedCodes;
  readonly setDocument: (next: AnnotationDocument) => void;
  readonly adopt: (records: readonly LayerRecord[]) => void;
  readonly drop: (ids: readonly string[]) => void;
  readonly savePolygon: (points: Float32Array, classKey?: string | null) => void;
  readonly saveMarker: (point: Point, classKey: string | null) => void;
  readonly removeMarker: (id: ShapeId) => void;
  readonly commit: (before: AnnotationDocument, after: AnnotationDocument, label: string) => void;
  readonly apply: (next: AnnotationDocument, label: string) => void;
  readonly latest: () => AnnotationDocument;
  readonly undo: () => string | null;
  readonly redo: () => string | null;
  readonly undoOrder: () => number | null;
  readonly redoOrder: () => number | null;
  readonly headId: () => EntryId | null;
  readonly fold: (id: EntryId, change: (doc: AnnotationDocument) => AnnotationDocument) => void;
  readonly target: GroupId | null;
  readonly setTarget: (id: GroupId | null) => void;
  readonly skipped: SkippedTarget | null;
  readonly layersKey: string;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly loaded: boolean;
  readonly saveState: SaveState;
  readonly unsaved: number;
  readonly saveAttempt: number;
  readonly refusedSaves: number;
  readonly retrySave: () => void;
  readonly settled: () => Promise<boolean>;
  readonly conflicts: readonly SaveConflict[];
  readonly resolveConflict: (conflict: SaveConflict, choice: Choice) => void;
  readonly incoming: readonly ChangeSummary[];
  readonly showIncoming: () => void;
  readonly noteActivity: () => void;
};

function codesOf(doc: AnnotationDocument, remotes: ReadonlyMap<ShapeId, Remote>): SavedCodes {
  const found = new Map<ShapeId, string>();
  for (const shapeId of doc.shapes.keys()) {
    const code = remotes.get(shapeId)?.code;
    if (code) found.set(shapeId, code);
  }
  return found;
}

function sameCodes(
  shown: SavedCodes,
  doc: AnnotationDocument,
  remotes: ReadonlyMap<ShapeId, Remote>,
): boolean {
  const wanted = codesOf(doc, remotes);
  return wanted.size === shown.size && [...wanted].every(([id, code]) => shown.get(id) === code);
}

type LoadedRecord = LayerRecord & { readonly created_at?: string };

const firstRead = { staleTime: 0, retry: false, meta: askedAhead } as const;

async function reviewRecords(
  client: QueryClient,
  slideId: string,
  reviewTaskId: string,
): Promise<readonly LoadedRecord[] | null> {
  const [saved, layer] = await Promise.all([
    takeEarly(earlyKeys.annotations(slideId), () => listAnnotations(slideId)),
    takeEarly(earlyKeys.reviewed(reviewTaskId, slideId), () =>
      client.query({
        ...getGetReviewedLayerQueryOptions(reviewTaskId, slideId),
        ...firstRead,
      }),
    ),
  ]);
  if (saved.status !== 200 || layer.status !== 200) return null;
  return inDrawnOrder([
    ...saved.data,
    ...[...layer.data.added, ...(layer.data.marks ?? [])].filter(
      (item) => item.deleted_at === null,
    ),
  ]);
}

async function savedRecords(
  slideId: string,
  sharedTaskId: string | null,
  reviewTaskId: string | null = null,
  client: QueryClient | null = null,
): Promise<readonly LoadedRecord[] | null> {
  if (reviewTaskId !== null && client !== null) {
    return reviewRecords(client, slideId, reviewTaskId);
  }
  if (sharedTaskId === null) {
    const list = () => listAnnotations(slideId);
    const saved = await (client === null
      ? list()
      : takeEarly(earlyKeys.annotations(slideId), list));
    return saved.status === 200 ? inDrawnOrder(saved.data) : null;
  }
  const read = () => readSharedLayer(sharedTaskId, slideId);
  const layer =
    client === null
      ? await read()
      : await client.query({
          queryKey: sharedLayerKey(sharedTaskId, slideId),
          queryFn: read,
          ...firstRead,
        });
  if (layer.status !== 200) return null;
  return inDrawnOrder(
    layer.data.objects.filter((item) => item.deleted_at === null && item.source === null),
  );
}

export function useSavedAnnotations(
  slideId: string,
  enabled: boolean,
  sharedTaskId: string | null = null,
  guard?: RefObject<LiveGuard>,
  reviewTaskId: string | null = null,
): SavedAnnotations {
  const [document, setDocumentState] = useState(createDocument);
  const [loaded, setLoaded] = useState(false);
  const [target, setTargetState] = useState<GroupId | null>(null);
  const targetRef = useRef<GroupId | null>(null);
  const [skipped, setSkipped] = useState<SkippedTarget | null>(null);
  const setTarget = useCallback((id: GroupId | null) => {
    targetRef.current = id;
    setTargetState(id);
    setSkipped(null);
  }, []);
  const { t } = useLingui();
  const loadFailed = useRef("");
  loadFailed.current = t`The annotations of this slide did not load. Trying again.`;
  const groupSaves = useMemo(
    () =>
      createGroupSaves(
        (body, version) => writeLayerGroups(slideId, sharedTaskId, body, version),
        refusedStatus,
        groupRetryMs,
      ),
    [slideId, sharedTaskId],
  );
  const groupsWaiting = useSyncExternalStore(groupSaves.subscribe, groupSaves.status).waiting;
  const [history, setHistoryState] = useState(createHistory);
  const current = useRef(document);
  const log = useRef(history);
  const remotes = useRef(new Map<ShapeId, Remote>());
  const deletedHere = useRef(new Set<string>());
  const me = okData(useGetMe().data)?.user_id;
  const queryClient = useQueryClient();
  const queue = useMemo(
    () =>
      createSaveQueue(
        reviewTaskId !== null
          ? reviewTaskTransport(reviewTaskId, slideId, () => {
              void queryClient.invalidateQueries({
                queryKey: getGetReviewedLayerQueryKey(reviewTaskId, slideId),
              });
              void queryClient.invalidateQueries({
                queryKey: getListReviewObjectsQueryKey(reviewTaskId, slideId),
              });
            })
          : sharedTaskId === null
            ? annotationTransport(slideId)
            : sharedLayerTransport(sharedTaskId, slideId),
      ),
    [slideId, sharedTaskId, reviewTaskId, queryClient],
  );
  const status = useSyncExternalStore(queue.subscribe, queue.status);
  const conflicts = useSyncExternalStore(queue.subscribe, queue.conflicts);

  const batch = useMemo(
    () =>
      createLiveBatch({
        known: () => {
          const versions = new Map<string, number>();
          for (const remote of remotes.current.values()) {
            if (remote.id !== null) versions.set(remote.id, remote.version);
          }
          return versions;
        },
        me: () => me ?? null,
        deletedHere: () => deletedHere.current,
        busy: () => queue.status().waiting > 0 || (guard?.current.busy() ?? false),
        protectedIds: () => {
          const held = new Set<string>();
          for (const shapeId of guard?.current.shapeIds() ?? []) {
            const id = remotes.current.get(shapeId)?.id;
            if (id) held.add(id);
          }
          return held;
        },
        apply: (changes) => {
          const before = current.current;
          const next = applyLiveChanges(before, remotes.current, changes);
          if (next === before) return;
          current.current = next;
          setDocumentState(next);
          log.current = carryServerChanges(log.current, before, next);
          setHistoryState(log.current);
        },
      }),
    [queue, me, guard],
  );
  const shownCodes = useRef<SavedCodes>(new Map());
  const codes = sameCodes(shownCodes.current, document, remotes.current)
    ? shownCodes.current
    : codesOf(document, remotes.current);
  shownCodes.current = codes;
  const incomingChanges = useSyncExternalStore(batch.subscribe, batch.pending);
  const incoming = useMemo(() => summarise(incomingChanges), [incomingChanges]);

  useEffect(() => () => batch.dispose(), [batch]);

  const pullLayer = useCallback(() => {
    if (sharedTaskId === null || !loaded) return;
    const answer = batch.ask();
    void savedRecords(slideId, sharedTaskId).then(
      (records) => {
        if (records !== null) answer(records);
      },
      () => undefined,
    );
  }, [batch, loaded, slideId, sharedTaskId]);

  useRoomEvents(
    enabled && sharedTaskId !== null ? `task:${sharedTaskId}` : null,
    me,
    (event) => {
      if (event.kind === layerChangedEvent && event.ids["slide"] === slideId) pullLayer();
    },
    pullLayer,
  );

  useEffect(() => {
    const resume = () => queue.flushNow();
    window.addEventListener("online", resume);
    return () => {
      window.removeEventListener("online", resume);
      queue.flushNow();
    };
  }, [queue]);

  useEffect(() => warnWhileUnsaved(queue), [queue]);
  const lostOnLeave = useRef("");
  lostOnLeave.current = t`A change on the slide you left was not saved, because someone else changed it first or it was refused.`;
  const lostGroups = useRef("");
  lostGroups.current = t`The groups of the slide you left were changed by someone else, so your last group edit was not saved.`;
  useEffect(
    () => tellAfterLeaving(queue, () => showUndoToast({ message: lostOnLeave.current })),
    [queue],
  );
  useEffect(() => warnWhileUnsaved(groupSaves), [groupSaves]);

  const setDocument = useCallback((next: AnnotationDocument) => {
    const kept = withoutUnseen(next);
    current.current = kept;
    setDocumentState(kept);
  }, []);

  const setHistory = useCallback((next: History) => {
    log.current = next;
    setHistoryState(next);
  }, []);

  const createFor = useCallback(
    (shape: Shape) => {
      const body = draftOf(shape);
      if (body === null) return;
      const remote: Remote = { id: null, version: 1 };
      remotes.current.set(shape.id, remote);
      queue.enqueueCreate(remote, body);
    },
    [queue],
  );

  const deleteFor = useCallback(
    (id: ShapeId) => {
      const remote = remotes.current.get(id);
      remotes.current.delete(id);
      if (remote?.id) deletedHere.current.add(remote.id);
      if (remote !== undefined) queue.enqueueRemove(remote);
    },
    [queue],
  );

  const updateFor = useCallback(
    (shape: Shape) => {
      const remote = remotes.current.get(shape.id);
      const body = draftOf(shape);
      if (remote !== undefined && body !== null) queue.enqueueUpdate(remote, body);
    },
    [queue],
  );

  const sync = useCallback(
    (previous: AnnotationDocument, next: AnnotationDocument) => {
      for (const id of previous.shapes.keys()) {
        if (!next.shapes.has(id)) deleteFor(id);
      }
      for (const [id, shape] of next.shapes) {
        const before = previous.shapes.get(id);
        if (before === undefined) createFor(shape);
        else if (before !== shape && !sameBody(before, shape)) updateFor(shape);
      }
    },
    [createFor, deleteFor, updateFor],
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    remotes.current.clear();
    deletedHere.current.clear();
    groupSaves.reset();
    setDocument(createDocument());
    setHistory(createHistory());
    setLoaded(false);
    let retry: number | undefined;
    let told = false;
    const failed = () => {
      if (cancelled) return;
      if (!told) showUndoToast({ message: loadFailed.current });
      told = true;
      retry = window.setTimeout(load, loadRetryMs);
    };
    const load = () => {
      const groups = takeEarly(earlyKeys.groups(slideId, sharedTaskId), () =>
        readLayerGroups(slideId, sharedTaskId),
      );
      groups.catch(() => {});
      void savedRecords(slideId, sharedTaskId, reviewTaskId, queryClient).then((records) => {
        if (cancelled) return;
        if (records === null) return failed();
        const mergeRecords = () => {
          const drawnWhileLoading = new Set([...remotes.current.values()].map(({ id }) => id));
          const saved = records.flatMap((annotation) => {
            if (drawnWhileLoading.has(annotation.id) || deletedHere.current.has(annotation.id))
              return [];
            const input = shapeOf(annotation);
            return input === null ? [] : [{ annotation, input }];
          });
          const added = addShapes(
            current.current,
            saved.map(({ input }) => input),
          );
          saved.forEach(({ annotation }, index) => {
            const shape = added.shapes[index];
            if (shape === undefined) return;
            remotes.current.set(shape.id, {
              id: annotation.id,
              version: annotation.version,
              code: annotation.code ?? null,
            });
          });
          return added.document;
        };
        const finish = (grouped: AnnotationDocument, remembered: string | null) => {
          groupSaves.saved = remembered;
          setDocument(grouped);
          setLoaded(true);
        };
        void groups.then(
          (response) => {
            if (cancelled) return;
            const next = mergeRecords();
            if (response.status !== 200) return finish(next, null);
            groupSaves.version = versionOfGroups(response.data);
            const grouped = withSavedGroups(next, response.data, remotes.current);
            finish(grouped, JSON.stringify(layerGroupsOf(grouped, remotes.current)));
          },
          () => {
            if (cancelled) return;
            groupSaves.known = false;
            finish(mergeRecords(), null);
          },
        );
      }, failed);
    };
    load();
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, [
    slideId,
    sharedTaskId,
    reviewTaskId,
    enabled,
    setDocument,
    setHistory,
    queryClient,
    groupSaves,
  ]);

  useEffect(() => {
    if (!enabled || !loaded) return;
    if (status.waiting > 0) {
      if (document.groups.size > 0 || (document.items?.size ?? 0) > 0) groupSaves.expect(true);
      return;
    }
    const body = layerGroupsOf(document, remotes.current);
    const waits = groupSaves.unsaved(body);
    groupSaves.expect(waits);
    if (!waits) return;
    const text = JSON.stringify(body);
    const empty = body.groups?.length === 0 && body.items?.length === 0;
    let stale = false;
    let timer: number | undefined;
    const refuse = () => {
      groupSaves.saved = text;
      groupSaves.expect(false);
    };
    const push = () => {
      void groupSaves
        .write(body, () => stale)
        .then(
          (response) => {
            if (stale || response === null) return;
            if (response.status === 409) {
              reloadGroups();
              return;
            }
            if (response.status < 500) refuse();
            else timer = window.setTimeout(push, groupRetryMs);
          },
          (error: unknown) => {
            if (stale) return;
            const refused = refusedStatus(error);
            if (refused === 409) reloadGroups();
            else if (refused !== null) refuse();
            else timer = window.setTimeout(push, groupRetryMs);
          },
        );
    };
    const reloadGroups = () => {
      void readLayerGroups(slideId, sharedTaskId).then((fresh) => {
        if (stale || fresh.status !== 200) return;
        const conflicted = groupSaves.known;
        groupSaves.known = true;
        groupSaves.version = versionOfGroups(fresh.data);
        const grouped = withSavedGroups(current.current, fresh.data, remotes.current);
        groupSaves.saved = JSON.stringify(layerGroupsOf(grouped, remotes.current));
        groupSaves.expect(false);
        setDocument(grouped);
        if (!conflicted && empty) return;
        showUndoToast({
          message: conflicted
            ? t`Someone else changed the groups, so they were reloaded. Your last group edit was not saved.`
            : t`The saved groups were loaded late. Your last group edit was not saved.`,
        });
      }, retryReload);
    };
    const retryReload = () => {
      if (!stale) timer = window.setTimeout(reloadGroups, groupRetryMs);
    };
    timer = groupSaves.known
      ? window.setTimeout(push, groupSaveDelayMs)
      : window.setTimeout(reloadGroups, groupRetryMs);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [
    document,
    enabled,
    groupSaves,
    loaded,
    setDocument,
    sharedTaskId,
    slideId,
    status.waiting,
    t,
  ]);

  useEffect(() => {
    if (!enabled || !loaded) return;
    return () => {
      void groupSaves
        .finish(queue, current.current, new Map(remotes.current))
        .then((kept) => kept || showUndoToast({ message: lostGroups.current }));
    };
  }, [enabled, groupSaves, loaded, queue]);

  const recordEdit = useCallback(
    (before: AnnotationDocument, after: AnnotationDocument, label: string) => {
      setHistory(record(log.current, before, after, label).history);
    },
    [setHistory],
  );

  const commit = useCallback(
    (before: AnnotationDocument, after: AnnotationDocument, label: string) => {
      recordEdit(before, after, label);
      sync(before, after);
    },
    [recordEdit, sync],
  );

  const savePolygon = useCallback(
    (points: Float32Array, classKey: string | null = null) => {
      const before = current.current;
      const added = addShape(before, { kind: "polygon", points, classKey });
      const placed = intoGroup(before, added.document, targetRef.current);
      setSkipped(skippedTarget(before, added.document, targetRef.current));
      setDocument(placed);
      recordEdit(before, placed, "Add outline");
      createFor(added.shape);
    },
    [setDocument, recordEdit, createFor],
  );

  const saveMarker = useCallback(
    (point: Point, classKey: string | null) => {
      const before = current.current;
      const added = dropMarker(before, point, classKey);
      const placed = intoGroup(before, added.document, targetRef.current);
      setSkipped(skippedTarget(before, added.document, targetRef.current));
      setDocument(placed);
      recordEdit(before, placed, "Add marker");
      createFor(added.shape);
    },
    [setDocument, recordEdit, createFor],
  );

  const removeMarker = useCallback(
    (id: ShapeId) => {
      const before = current.current;
      const next = deleteMarker(before, id);
      if (next === before) return;
      setDocument(next);
      recordEdit(before, next, "Remove marker");
      deleteFor(id);
    },
    [setDocument, recordEdit, deleteFor],
  );

  const apply = useCallback(
    (next: AnnotationDocument, label: string) => {
      const before = current.current;
      if (next === before) return;
      const placed = intoGroup(before, next, targetRef.current);
      const missed = skippedTarget(before, next, targetRef.current);
      if (missed !== null) setSkipped(missed);
      setDocument(placed);
      commit(before, placed, label);
    },
    [setDocument, commit],
  );

  const travel = useCallback(
    (step: typeof undo | typeof redo): string | null => {
      if (guard?.current.pressing?.() === true) return null;
      const applied = step(log.current);
      if (applied === null) return null;
      const previous = current.current;
      setHistory(applied.history);
      setDocument(applied.document);
      sync(previous, applied.document);
      return applied.label;
    },
    [setHistory, setDocument, sync, guard],
  );

  const undoLast = useCallback(() => travel(undo), [travel]);
  const redoLast = useCallback(() => travel(redo), [travel]);
  const undoOrderNow = useCallback(() => undoOrder(log.current), []);
  const redoOrderNow = useCallback(() => redoOrder(log.current), []);

  const foldInto = useCallback(
    (id: EntryId, change: (doc: AnnotationDocument) => AnnotationDocument) => {
      const folded = fold(log.current, id, change);
      setHistory(folded.history);
      if (folded.document === null) return;
      const previous = current.current;
      setDocument(folded.document);
      sync(previous, folded.document);
    },
    [setHistory, setDocument, sync],
  );

  const resolveConflict = useCallback(
    (conflict: SaveConflict, choice: Choice) => {
      if (choice === "theirs") {
        const held = [...remotes.current].find(([, remote]) => remote === conflict.remote);
        const shapeId = held === undefined ? null : held[0];
        const adopted = adoptTheirs(current.current, shapeId, conflict.theirs);
        if (shapeId !== null) remotes.current.delete(shapeId);
        if (adopted.shapeId !== null) remotes.current.set(adopted.shapeId, conflict.remote);
        setDocument(adopted.document);
      }
      queue.resolve(conflict, choice);
    },
    [queue, setDocument],
  );

  const latest = useCallback(() => current.current, []);

  const takeServer = useCallback(
    (changes: readonly LiveChange[]) => {
      const before = current.current;
      const next = applyLiveChanges(before, remotes.current, changes);
      if (next === before) return;
      setHistory(carryServerChanges(log.current, before, next));
      setDocument(next);
    },
    [setDocument, setHistory],
  );
  const adopt = useCallback(
    (records: readonly LayerRecord[]) =>
      takeServer(
        records.map((record) => ({ kind: "add", annotationId: record.id, record }) as const),
      ),
    [takeServer],
  );
  const drop = useCallback(
    (ids: readonly string[]) =>
      takeServer(ids.map((id) => ({ kind: "remove", annotationId: id, by: me ?? null }) as const)),
    [takeServer, me],
  );

  return {
    document,
    codes,
    setDocument,
    latest,
    adopt,
    drop,
    savePolygon,
    saveMarker,
    removeMarker,
    commit,
    apply,
    undo: undoLast,
    redo: redoLast,
    undoOrder: undoOrderNow,
    redoOrder: redoOrderNow,
    headId: () => log.current.entries[log.current.cursor - 1]?.id ?? null,
    fold: foldInto,
    target,
    setTarget,
    layersKey: `parfocal.layers.open:${sharedTaskId ?? "slide"}:${slideId}`,
    skipped,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
    loaded,
    saveState: groupsWaiting > 0 && restingPhases.includes(status.phase) ? "saving" : status.phase,
    unsaved: status.waiting + groupsWaiting,
    saveAttempt: status.attempt,
    refusedSaves: status.refused,
    retrySave: queue.flushNow,
    settled: queue.settled,
    conflicts,
    resolveConflict,
    incoming,
    showIncoming: batch.flushNow,
    noteActivity: batch.touch,
  };
}
