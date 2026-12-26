import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  type Thread,
  useGetMe,
  useListThreads,
  useListThreadsOnSlide,
} from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { sameObjectId, shownObjectId } from "@parfocal/ui/lib/object-id";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { fingerPans } from "../devices/pen-touch.ts";
import { useEscRegistry } from "../keys/esc-owner.tsx";
import { markTried } from "../screens/home/getting-started.ts";
import { usePeople } from "../screens/people.ts";
import { okData } from "../screens/placeholder.tsx";
import { useMentionable } from "../screens/review/use-mentionable.ts";
import { draftPlace, keepDraft } from "../session/kept-drafts.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import type { SlideAreaEntry } from "../viewer/slide-areas.ts";
import type { ViewerEngine } from "../viewer/viewer-engine.ts";
import { screenToSlide, slideToScreen } from "../viewer/viewer-engine.ts";
import { type AnchorPlace, anchorArea, anchorCorner, anchorRowKey } from "./anchor-place.ts";
import { bindClickPress, clickSlopScreenPixels } from "./click-press.ts";
import { AnchorMarks, AnchorOutline, DraftMark, SelectionComment } from "./comment-anchors.tsx";
import {
  layerNames,
  onLayerComment,
  onRowThread,
  openedThread,
  publishLayerNames,
  publishThreadCounts,
  reachMention,
  setOpenedThread,
  useLayerNames,
  useOpenedThread,
} from "./comment-bus.ts";
import {
  type DraftIds,
  draftIdsOf,
  draftKeyOf,
  placeDraft,
  usePlacedDrafts,
} from "./comment-drafts.ts";
import { publishReferences } from "./comment-references.ts";
import {
  areaOfExtent,
  type CommentDraft,
  type CommentTarget,
  regionTarget,
  targetExtent,
  targetLabel,
  targetOfShapes,
  targetThread,
} from "./comment-target.ts";
import type { AnnotationDocument } from "./document.ts";
import { useSavedCodes } from "./drawn-object-ids.ts";
import { pickShape } from "./hit-test.ts";
import { markOnStage } from "./mark-spacing.ts";
import { anchorReferences, drawnReferences } from "./pin-references.ts";
import type { PinRegistry } from "./pin-registry.ts";
import { removalDetail, removalTitle } from "./pin-removal.ts";
import { PinThread } from "./pin-thread.tsx";
import { dropPin, movePin, pinHitScreenPixels, pinPoint, placePin, pointOfAnchor } from "./pins.ts";
import type { Point } from "./polygon-draft.ts";
import {
  lookupResultAt,
  publishWantedResults,
  type ResultObject,
  resultAt,
  resultExtent,
  resultFor,
  useCurrentResult,
  useResultObjects,
} from "./result-objects.ts";
import type { ShapeId } from "./shapes.ts";
import { useStageRect } from "./stage-size.ts";
import { TargetComposer } from "./target-composer.tsx";
import {
  homeOf,
  moveThreadPin,
  removeThread,
  replyInThread,
  startThread,
  type ThreadHome,
  threadKey,
  threadListKey,
} from "./thread-home.ts";
import { popoverEdge, popoverSpot } from "./thread-popover.ts";

type PinLayerProps = {
  engine: ViewerEngine;
  stage: HTMLElement;
  tool: string;
  registry?: PinRegistry;
  areas?: readonly SlideAreaEntry[];
  selected?: readonly ShapeId[];
  document: AnnotationDocument;
  projectId?: string | undefined;
  taskId: string | undefined;
  slideId: string;
  micronsPerPixel: number | null;
  onDocumentChange: (next: AnnotationDocument) => void;
  onCommit: (before: AnnotationDocument, after: AnnotationDocument, label: string) => void;
};

const onPinOrThread = (event: Event) =>
  event.target instanceof Element &&
  event.target.closest(
    '[data-slot="comment-pin"], [data-slot="comment-anchor"], [data-testid="pin-thread"], [data-testid="pin-composer"], [data-testid="stage-menu"], [data-slot="comment-draft"]',
  ) !== null;

const noPlaceReason = "Open the slide from its project to comment on it";

type Removal = { threadIds: readonly string[]; proceed: () => void };

type Drag = { threadId: string; point: Point; moved: boolean };

const setOpenId = (id: string | null) =>
  setOpenedThread(id === null ? null : { id, where: "slide" });

const toggleThread = (id: string) => {
  const now = openedThread();
  setOpenId(now?.where === "slide" && now.id === id ? null : id);
};

const selectCommented = (id: string, slideId: string) =>
  reachMention({ kind: "object", id: shownObjectId(id), still: true }, slideId);

const noAreas: readonly SlideAreaEntry[] = [];
const noSelection: readonly ShapeId[] = [];

type Box = { from: Point; to: Point };

const openThreadOn = (threads: readonly Thread[], objectId: string, set?: string) =>
  threads.find(
    (thread) =>
      thread.resolved_at === null &&
      thread.anchor.object_id &&
      sameObjectId(thread.anchor.object_id, objectId) &&
      (set === undefined || !thread.anchor.result_set_id || thread.anchor.result_set_id === set),
  );

const resultTarget = (item: ResultObject): CommentTarget => ({
  kind: "object",
  objectId: item.id,
  shapes: [],
  extent: resultExtent(item) ?? undefined,
  resultSet: item.set,
});

const openObjectIds = (threads: readonly Thread[]) =>
  [
    ...new Set(
      threads.flatMap((thread) => {
        const id = thread.anchor.object_id;
        return thread.resolved_at === null && thread.anchor.kind === "object" && id ? [id] : [];
      }),
    ),
  ].sort();

export function PinLayer({
  engine,
  stage,
  tool,
  registry,
  areas = noAreas,
  selected = noSelection,
  document: doc,
  projectId,
  taskId,
  slideId,
  micronsPerPixel,
  onDocumentChange,
  onCommit,
}: PinLayerProps) {
  const { t } = useLingui();
  const active = tool === "comment";
  const selecting = tool === "select";
  const someone = t`someone`;
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const rect = useStageRect(stage);
  const people = usePeople();
  const members = useMentionable();
  const queryClient = useQueryClient();
  const listed = useListThreads(taskId ?? "", slideId, undefined, {
    query: { enabled: taskId !== undefined },
  });
  const onSlide = useListThreadsOnSlide(projectId ?? "", slideId, undefined, {
    query: { enabled: projectId !== undefined },
  });
  const threads: Thread[] = [
    ...(taskId === undefined ? [] : (okData(listed.data) ?? [])),
    ...(projectId === undefined ? [] : (okData(onSlide.data) ?? [])),
  ];
  const startHome: ThreadHome | null =
    taskId !== undefined || projectId !== undefined
      ? { projectId: projectId ?? "", slideId, taskId: taskId ?? null }
      : null;
  const refreshList = (home: ThreadHome) =>
    void queryClient.invalidateQueries({ queryKey: threadListKey(home) });
  const codes = useSavedCodes();
  const names = useLayerNames();
  const layerName = (key: string) => names.find((item) => item.key === key)?.name;
  const results = useResultObjects(slideId);
  const currentResult = useCurrentResult(slideId);
  const place: AnchorPlace = { doc, codes, areas, results };
  const currentItem = currentResult === null ? undefined : resultFor(results, areas, currentResult);
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  const [sentDraft, setSentDraft] = useState<CommentDraft | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const opened = useOpenedThread();
  const openId = opened?.where === "slide" ? opened.id : null;
  useEffect(() => () => setOpenedThread(null), []);
  const me = okData(useGetMe().data)?.user_id;
  const drafts = draftPlace(slideId, taskId);
  const placed = usePlacedDrafts(me, drafts);
  const now = {
    doc,
    engine,
    onDocumentChange,
    onCommit,
    draft,
    openId,
    place,
    selected,
    threads,
    currentResult,
  };
  const latest = useRef(now);
  latest.current = now;
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removalFailed, setRemovalFailed] = useState(false);
  const move = useMutation({
    mutationFn: ({ thread, point }: { thread: Thread; point: Point }) =>
      moveThreadPin(homeOf(thread), thread.id, {
        geometry: { type: "Point", coordinates: [point.x, point.y] },
      }),
    onSuccess: (_, { thread }) => refreshList(homeOf(thread)),
    onError: (_, { thread }) => {
      const { doc: shown } = latest.current;
      const placement = shown.pins.get(thread.id);
      const byHand = handMoved.current.delete(thread.id);
      if (placement === undefined || (placement.shapeId !== null && !byHand)) return;
      latest.current.onDocumentChange(dropPin(shown, thread.id));
      showUndoToast({ message: t`The pin could not be moved, so it is back in its old place.` });
    },
  });
  const handMoved = useRef(new Set<string>());
  const sentPoints = useRef(new Map<string, string>());
  const closeThread = useCallback(() => setOpenId(null), []);
  const create = useMutation({
    mutationFn: ({ home, data }: { home: ThreadHome; data: Parameters<typeof startThread>[1] }) =>
      startThread(home, data),
  });
  const answer = useMutation({
    mutationFn: ({ thread, body }: { thread: Thread; body: string }) =>
      replyInThread(homeOf(thread), thread.id, { body }),
  });
  const dragStart = useRef<{ from: Point; grab: Point; pointerId: number } | null>(null);
  const dragNow = useRef<Drag | null>(null);
  const showDrag = (next: Drag | null) => {
    dragNow.current = next;
    setDrag(next);
  };

  const openTarget = useCallback(
    (target: CommentTarget, clicked?: Point) => {
      const { doc: shown, place: where } = latest.current;
      const area =
        target.kind === "layer"
          ? anchorArea({ kind: "layer", layer: target.layer }, where)
          : areaOfExtent(targetExtent(shown, target));
      const at = clicked ?? (area === null ? null : { x: area.x + area.width, y: area.y });
      if (at === null) return;
      setOpenId(null);
      setDraft({ target, at, clicked });
      if (target.kind === "object") selectCommented(target.objectId, slideId);
    },
    [slideId],
  );

  const commentOnResult = useCallback(
    (item: ResultObject, clicked?: Point) => {
      const existing = clicked
        ? undefined
        : openThreadOn(latest.current.threads, item.id, item.set);
      if (existing !== undefined) {
        setDraft(null);
        setOpenId(existing.id);
        return;
      }
      openTarget(resultTarget(item), clicked);
    },
    [openTarget],
  );

  const commentOnSelection = useCallback(() => {
    const { doc: shown, selected: picked, place: where, currentResult: chosen } = latest.current;
    const target = targetOfShapes(shown, where.codes, picked);
    if (target !== null) {
      openTarget(target);
      return;
    }
    const item = chosen === null ? undefined : resultFor(where.results ?? [], where.areas, chosen);
    if (item !== undefined) commentOnResult(item);
  }, [openTarget, commentOnResult]);

  useEffect(() => {
    setDraft(null);
    setBox(null);
    if (tool !== "comment") return;
    if (latest.current.selected.length > 0 || latest.current.currentResult !== null) {
      commentOnSelection();
    }
  }, [tool, commentOnSelection]);

  useEffect(
    () =>
      onLayerComment((key) => {
        const name = layerNames().find((item) => item.key === key)?.name ?? key;
        const area = anchorArea({ kind: "layer", layer: key }, latest.current.place);
        if (area !== null) void latest.current.engine.flyToArea(area);
        openTarget({ kind: "layer", layer: key, name });
      }),
    [openTarget],
  );

  const escRegistry = useEscRegistry();
  useEffect(
    () =>
      escRegistry?.add("comment", {
        open: () => latest.current.openId !== null || latest.current.draft !== null,
        peel: () => {
          if (latest.current.openId !== null) setOpenId(null);
          else setDraft(null);
        },
      }),
    [escRegistry],
  );

  useEffect(() => {
    if (!active) return;
    return bindClickPress(stage, {
      engine: () => latest.current.engine,
      ignore: onPinOrThread,
      onClick: (event) => {
        const current = latest.current.engine.getCamera();
        const at = screenToSlide(
          current,
          stage.getBoundingClientRect(),
          event.clientX,
          event.clientY,
        );
        const { doc: shown, place: where } = latest.current;
        const reach = pinHitScreenPixels / 2 ** current.zoom;
        const hit = pickShape(shown, at, reach);
        const target = hit === null ? null : targetOfShapes(shown, where.codes, [hit.id]);
        const result =
          target === null
            ? (resultAt(where.results ?? [], at, reach) ?? lookupResultAt(slideId, at, reach))
            : null;
        if (target !== null) openTarget(target, at);
        else if (result !== null) commentOnResult(result, at);
        else setDraft({ target: { kind: "point", at }, at });
      },
      onDrag: (from, event, done) => {
        const current = latest.current.engine.getCamera();
        const bounds = stage.getBoundingClientRect();
        const start = screenToSlide(current, bounds, from.clientX, from.clientY);
        const end = screenToSlide(current, bounds, event.clientX, event.clientY);
        if (!done) {
          setDraft(null);
          setBox({ from: start, to: end });
          return;
        }
        setBox(null);
        openTarget(regionTarget(start, end));
      },
    });
  }, [active, stage, slideId, openTarget, commentOnResult]);

  const inTask = taskId !== undefined;
  const existingFor = (on: CommentTarget) =>
    on.kind === "object" && on.shapes.length === 0
      ? openThreadOn(threads, on.objectId, on.resultSet)
      : undefined;
  const idsOf = (on: CommentTarget) =>
    draftIdsOf(drafts, draftKeyOf(on, inTask), existingFor(on)?.id);
  const forget = (sent: CommentDraft, ids: DraftIds) => {
    if (me === undefined) return;
    keepDraft(me, ids.id, "");
    if (ids.earlier !== undefined) keepDraft(me, ids.earlier, "");
    placeDraft(me, drafts, draftKeyOf(sent.target, inTask), sent, false);
  };
  const sending =
    sentDraft !== null &&
    draft !== null &&
    draftKeyOf(sentDraft.target, inTask) === draftKeyOf(draft.target, inTask);

  const draftAt = draft ? slideToScreen(camera, rect, draft.at) : null;
  const toleranceNow = () => pinHitScreenPixels / 2 ** latest.current.engine.getCamera().zoom;

  const send = (text: string) => {
    const current = latest.current.draft;
    const data = current === null ? null : targetThread(current.target, text, members);
    if (current === null || data === null || startHome === null) return;
    setSentDraft(current);
    const existing = existingFor(current.target);
    const ids = idsOf(current.target);
    if (existing !== undefined) {
      answer.mutate(
        { thread: existing, body: data.body },
        {
          onSuccess: (response) => {
            if (response.status >= 300) return;
            forget(current, ids);
            refreshList(homeOf(existing));
            void queryClient.invalidateQueries({
              queryKey: threadKey(homeOf(existing), existing.id),
            });
            setDraft((open) => (open === current ? null : open));
            if (latest.current.draft === current) setOpenId(existing.id);
          },
        },
      );
      return;
    }
    const point = current.target.kind === "point" ? current.target.at : null;
    const home = startHome;
    create.mutate(
      { home, data },
      {
        onSuccess: (response) => {
          if (response.status !== 201) return;
          forget(current, ids);
          markTried("comment");
          const { doc: before } = latest.current;
          if (point !== null) {
            latest.current.onDocumentChange(
              placePin(before, response.data.id, point, toleranceNow()),
            );
          }
          refreshList(home);
          setDraft((open) => (open === current ? null : open));
        },
      },
    );
  };

  const releaseDrag = (threadId: string) => {
    const { doc: before } = latest.current;
    const current = dragNow.current;
    showDrag(null);
    dragStart.current = null;
    if (current === null) return;
    if (!current.moved) {
      setDraft(null);
      toggleThread(threadId);
      return;
    }
    setOpenId(null);
    handMoved.current.add(threadId);
    const after = movePin(before, threadId, current.point, toleranceNow());
    latest.current.onDocumentChange(after);
    latest.current.onCommit(before, after, "Move comment pin");
  };

  const confirmRemoval = async () => {
    if (removal === null) return;
    setRemoving(true);
    setRemovalFailed(false);
    const gone: string[] = [];
    for (const threadId of removal.threadIds) {
      try {
        const thread = threads.find((item) => item.id === threadId);
        if (thread === undefined) {
          gone.push(threadId);
          continue;
        }
        const response = await removeThread(homeOf(thread), threadId);
        if (response.status === 204) gone.push(threadId);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 404) break;
        gone.push(threadId);
      }
    }
    let next = latest.current.doc;
    for (const threadId of gone) next = dropPin(next, threadId);
    if (next !== latest.current.doc) latest.current.onDocumentChange(next);
    for (const thread of threads) refreshList(homeOf(thread));
    setRemoving(false);
    if (gone.length < removal.threadIds.length) {
      setRemovalFailed(true);
      return;
    }
    setOpenId(null);
    setRemoval(null);
    removal.proceed();
  };

  const pins = threads.flatMap((thread) => {
    if (thread.resolved_at !== null) return [];
    const dragged = drag?.threadId === thread.id ? drag.point : null;
    const point = dragged ?? pinPoint(doc, thread.id, pointOfAnchor(thread.anchor));
    return point === null ? [] : [{ thread, point }];
  });

  const anchors = new Map<string, Point>();
  for (const { thread, point } of pins) {
    if (thread.anchor.kind === "point") anchors.set(thread.id, point);
  }
  const serverPoints = new Map<string, Point>();
  for (const thread of threads) {
    const saved = pointOfAnchor(thread.anchor);
    if (saved !== null && thread.resolved_at === null) serverPoints.set(thread.id, saved);
  }

  if (registry) {
    registry.anchors = serverPoints;
    registry.open = (threadId) => {
      setDraft(null);
      setOpenId(threadId);
    };
    registry.remove = (threadIds, proceed) => {
      setRemovalFailed(false);
      setRemoval({ threadIds, proceed });
    };
  }

  const settledKey = pins
    .map(({ thread, point }) => `${thread.id}:${point.x},${point.y}`)
    .join("|");
  const syncMoves = useRef<() => void>(() => undefined);
  syncMoves.current = () => {
    if (drag !== null) return;
    for (const [threadId, point] of anchors) {
      const saved = serverPoints.get(threadId);
      if (saved === undefined) continue;
      const key = `${point.x},${point.y}`;
      if (Math.abs(saved.x - point.x) < 1e-6 && Math.abs(saved.y - point.y) < 1e-6) {
        sentPoints.current.delete(threadId);
        continue;
      }
      if (sentPoints.current.get(threadId) === key) continue;
      sentPoints.current.set(threadId, key);
      const thread = threads.find((item) => item.id === threadId);
      if (thread !== undefined) move.mutate({ thread, point });
    }
  };
  useEffect(() => {
    if (settledKey === "" && drag !== null) return;
    const timer = window.setTimeout(() => syncMoves.current(), 250);
    return () => window.clearTimeout(timer);
  }, [settledKey, drag]);

  const marks = threads.flatMap((thread) => {
    if (thread.resolved_at !== null || thread.anchor.kind === "point") return [];
    const corner = anchorCorner(thread.anchor, place);
    return corner === null ? [] : [{ thread, point: corner }];
  });
  const rowCounts = new Map<string, number>();
  for (const { thread } of marks) {
    const key = anchorRowKey(thread.anchor, place);
    if (key !== null) rowCounts.set(key, (rowCounts.get(key) ?? 0) + 1);
  }
  useEffect(() => publishThreadCounts(rowCounts));
  const rowThread = useRef<(key: string) => void>(() => undefined);
  rowThread.current = (key) => {
    const found = marks.find(({ thread }) => anchorRowKey(thread.anchor, place) === key);
    if (found === undefined) return;
    setDraft(null);
    setOpenId(found.thread.id);
  };
  useEffect(() => onRowThread((key) => rowThread.current(key)), []);
  useEffect(() => () => publishThreadCounts(new Map()), []);
  const wantedIds = openObjectIds(threads).join(",");
  useEffect(
    () => publishWantedResults(slideId, wantedIds === "" ? [] : wantedIds.split(",")),
    [slideId, wantedIds],
  );
  useEffect(
    () => () => {
      publishWantedResults(slideId, []);
      publishLayerNames([]);
    },
    [slideId],
  );
  const referenceSource = `pins:${slideId}`;
  const drawn = useMemo(() => drawnReferences(doc, codes), [doc, codes]);
  useEffect(() => publishReferences(referenceSource, [...drawn, ...anchorReferences(threads)]));
  useEffect(() => () => publishReferences(referenceSource, []), [referenceSource]);

  const pinned = pins.find(({ thread }) => thread.id === opened?.id);
  const unpinned =
    pinned || opened === null ? undefined : threads.find((item) => item.id === opened.id);
  const unpinnedAt = unpinned ? anchorCorner(unpinned.anchor, place) : null;
  const shown =
    openId === null
      ? undefined
      : (pinned ?? (unpinned && unpinnedAt ? { thread: unpinned, point: unpinnedAt } : undefined));
  const shownAt = shown ? slideToScreen(camera, rect, shown.point) : null;
  const drafted =
    draft === null || draft.target.kind === "point"
      ? null
      : draft.target.kind === "layer"
        ? anchorArea({ kind: "layer", layer: draft.target.layer }, place)
        : areaOfExtent(targetExtent(doc, draft.target));
  const outlined =
    box !== null
      ? areaOfExtent(regionTarget(box.from, box.to).extent)
      : (drafted ?? (unpinned ? anchorArea(unpinned.anchor, place) : null));

  return (
    <div
      data-testid="pin-layer"
      data-pins={pins.length}
      data-placing={active ? "on" : "off"}
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {pins.map(({ thread, point }) => {
        const at = slideToScreen(camera, rect, point);
        const author = people(thread.created_by);
        return (
          <button
            key={thread.id}
            type="button"
            data-slot="comment-pin"
            data-thread={thread.id}
            data-linked={doc.pins.get(thread.id)?.shapeId ?? ""}
            data-dragging={drag?.threadId === thread.id}
            aria-label={t`${author?.initials ?? "?"}, comment by ${author?.name ?? someone}: ${thread.title}`}
            title={thread.title}
            className={`${selecting ? "pointer-events-none" : "pointer-events-auto"} absolute grid size-7 -translate-y-full cursor-grab place-items-center rounded-full rounded-bl-none border-0 bg-accent-fill p-0 font-semibold text-caption text-on-accent shadow-md active:cursor-grabbing`}
            style={{
              left: at.x,
              top: at.y,
              visibility:
                drag?.threadId === thread.id || markOnStage(at, rect) ? undefined : "hidden",
            }}
            onPointerDown={(event) => {
              if (fingerPans(event) || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const grabbed = screenToSlide(
                latest.current.engine.getCamera(),
                stage.getBoundingClientRect(),
                event.clientX,
                event.clientY,
              );
              dragStart.current = {
                from: { x: event.clientX, y: event.clientY },
                grab: { x: point.x - grabbed.x, y: point.y - grabbed.y },
                pointerId: event.pointerId,
              };
              showDrag({ threadId: thread.id, point, moved: false });
            }}
            onPointerMove={(event) => {
              const current = dragNow.current;
              if (current === null || current.threadId !== thread.id) return;
              const start = dragStart.current;
              if (start === null || start.pointerId !== event.pointerId) return;
              const away = Math.hypot(event.clientX - start.from.x, event.clientY - start.from.y);
              if (!current.moved && away <= clickSlopScreenPixels) return;
              const pointer = screenToSlide(
                latest.current.engine.getCamera(),
                stage.getBoundingClientRect(),
                event.clientX,
                event.clientY,
              );
              showDrag({
                threadId: thread.id,
                moved: true,
                point: { x: pointer.x + start.grab.x, y: pointer.y + start.grab.y },
              });
            }}
            onPointerUp={(event) => {
              if (dragStart.current?.pointerId === event.pointerId) releaseDrag(thread.id);
            }}
            onLostPointerCapture={(event) => {
              if (dragStart.current?.pointerId !== event.pointerId) return;
              dragStart.current = null;
              showDrag(null);
            }}
            onClick={(event) => {
              if (event.detail > 0) return;
              setDraft(null);
              toggleThread(thread.id);
            }}
          >
            {author?.initials ?? "?"}
          </button>
        );
      })}
      <AnchorMarks
        marks={marks}
        camera={camera}
        rect={rect}
        openId={opened?.id ?? null}
        layerName={layerName}
        initials={(thread) => people(thread.created_by)?.initials ?? "?"}
        onOpen={(thread) => {
          setDraft(null);
          toggleThread(thread.id);
          if (thread.anchor.object_id) selectCommented(thread.anchor.object_id, slideId);
        }}
      />
      {placed.map((item) => (
        <DraftMark
          key={item.key}
          owner={me}
          ids={idsOf(item.draft.target)}
          label={targetLabel(item.draft.target)}
          at={slideToScreen(camera, rect, item.draft.at)}
          rect={rect}
          open={draft !== null && draftKeyOf(draft.target, inTask) === item.key}
          onOpen={() => {
            setOpenId(null);
            setDraft(item.draft);
          }}
        />
      ))}
      <AnchorOutline area={outlined} camera={camera} rect={rect} />
      {selecting ? (
        <SelectionComment
          stage={stage}
          count={selected.length > 0 ? selected.length : currentItem === undefined ? 0 : 1}
          label={
            selected.length === 0 && currentItem !== undefined
              ? t`Comment on ${currentResult}`
              : undefined
          }
          onComment={commentOnSelection}
        />
      ) : null}
      {shown && shownAt ? (
        <PinThread
          key={shown.thread.id}
          thread={shown.thread}
          document={doc}
          micronsPerPixel={micronsPerPixel}
          spot={popoverSpot(shownAt, { width: rect.width, height: rect.height })}
          maxHeight={rect.height - popoverEdge * 2}
          onClose={closeThread}
        />
      ) : null}
      <SmallModal
        open={removal !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoval(null);
        }}
        title={removalTitle(removal?.threadIds.length ?? 0)}
        subtitle={removalDetail(removal?.threadIds ?? [], threads)}
        primaryLabel={t`Delete`}
        primaryBusy={removing}
        onPrimary={() => void confirmRemoval()}
        onCancel={() => setRemoval(null)}
      >
        {removalFailed ? (
          <InlineError>
            <Trans>
              Some threads could not be deleted. Only the person who started a thread or a project
              owner deletes it.
            </Trans>
          </InlineError>
        ) : null}
      </SmallModal>
      {draft && draftAt ? (
        <>
          {draft.target.kind === "point" ? (
            <span
              data-testid="pin-draft"
              aria-hidden
              className="absolute size-7 -translate-y-full rounded-full rounded-bl-none bg-accent-fill opacity-70"
              style={{ left: draftAt.x, top: draftAt.y }}
            />
          ) : null}
          <TargetComposer
            key={draftKeyOf(draft.target, inTask)}
            target={draft.target}
            at={draftAt}
            rect={rect}
            offReason={startHome === null ? noPlaceReason : undefined}
            failed={(create.isError || answer.isError) && sending}
            busy={(create.isPending || answer.isPending) && sending}
            owner={me}
            draftIds={idsOf(draft.target)}
            onWritten={(written) => {
              if (me === undefined) return;
              placeDraft(me, drafts, draftKeyOf(draft.target, inTask), draft, written);
            }}
            onSend={send}
            onCancel={() => setDraft(null)}
            onPinInstead={
              draft.clicked === undefined
                ? undefined
                : () => {
                    const at = draft.clicked ?? draft.at;
                    setDraft({ target: { kind: "point", at }, at });
                  }
            }
          />
        </>
      ) : null}
    </div>
  );
}
