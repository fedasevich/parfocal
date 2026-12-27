import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetCellChunkUrl,
  getGetCellSummaryUrl,
  type RegionMeasurement,
  type ResultSet,
  type SetRegion,
  useGetReviewTask,
  useListResultSetRegions,
  useListReviewObjects,
  useListSlideResultSets,
} from "@parfocal/api-client";
import { InspectorCard } from "@parfocal/ui/components/inspector";
import { Switch } from "@parfocal/ui/components/switch";
import { Zone } from "@parfocal/ui/components/zone";
import {
  lazy,
  type ReactNode,
  type RefObject,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { clickSlopScreenPixels } from "../annotations/click-press.ts";
import { OutlineShape } from "../annotations/outline-shape.tsx";
import { thumbPathOfRing } from "../annotations/outline-thumb.ts";
import type { Shaped } from "../annotations/shape-parts.ts";
import { slideAt } from "../annotations/stage-pointer.ts";
import { ResultSetDownloadMenu } from "../results/result-set-download.tsx";
import { okData } from "../screens/placeholder.tsx";
import { showsClaim, toReviewStyle } from "../screens/review/decision-style.ts";
import { reviewedSetKey, shownSetsOf, taskDisplayView } from "../screens/review/display-model.ts";
import { useDisplayChoice } from "../screens/review/use-display-choice.ts";
import { useMyDisplay } from "../screens/review/use-my-display.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { smallestJudgedPx } from "./calm-camera.ts";
import { type CellComments, useCellCommentObjects } from "./cell-comment-objects.ts";
import type { SetHoverLook } from "./cell-hover-data.ts";
import { ChunkDrawings } from "./chunk-drawings.ts";
import type { ClassPaint } from "./class-paint.ts";
import { cellNumberOf } from "./focus-object.ts";
import { ClassKeys, useNamedClasses } from "./hidden-classes.ts";
import { DockCard, useDocked } from "./inspector-slots.tsx";
import { opensAtPlace } from "./kept-place.ts";
import type { ViewerModule } from "./magnification-control.tsx";
import { type CellRetype, RetypeAiCell } from "./picked-cell-retype.tsx";
import { RegionTableScope, RegionTables, TableToggle } from "./region-tables.tsx";
import {
  cellAt,
  type PickedCell,
  type PickedRegion,
  pickedRegionOf,
  pickSlopScreenPixels,
  regionAt,
} from "./result-cell-pick.ts";
import { chosenAmong, shownByDefault } from "./result-set-state.ts";
import { ClassLegend, SetOpacity } from "./set-legend.tsx";
import { SetMaps, useHiddenIndexes, useSetPaints } from "./set-maps.tsx";
import { useDrawnSetOpacity } from "./set-opacity.ts";
import { useMapHost, useSlideMap } from "./slide-maps.ts";
import {
  chunkCells,
  mergeRegions,
  outlineArea,
  regionBox,
  regionPageLimit,
  setRegions,
  viewportRect,
} from "./stage-geometry.ts";
import { useStainedSet } from "./stain/use-stained-set.tsx";
import { StartTaskWithSlide } from "./start-task-with-slide.tsx";
import { useReviewConfidence, useScoreHidden } from "./use-score-hidden.ts";
import { useSetCellHover } from "./use-set-cell-hover.ts";
import {
  type CellChunk,
  httpCellSource,
  lodDensityBelowPx,
  PagedCells,
  type ViewerEngine,
} from "./viewer-engine.ts";

const StageRegionTable = lazy(() =>
  import("./stage-region-table.tsx").then((module) => ({ default: module.StageRegionTable })),
);

const cellRetryMs = 2000;
const cellRetryLimit = 5;

const noObjects: ReturnType<typeof chunkCells> = [];

const sameOrigin: typeof fetch = (input, init) =>
  fetch(input, { ...init, credentials: "same-origin" });

function useStageSize() {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = frame.current;
    if (node === null) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { frame, size };
}

function usePagedCells(setId: string, onFailed: () => void) {
  const [paged, setPaged] = useState<PagedCells | null>(null);
  const [version, setVersion] = useState(0);
  const failed = useRef(onFailed);
  failed.current = onFailed;
  useEffect(() => {
    let frame = 0;
    const redraw = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setVersion((value) => value + 1);
      });
    };
    const aborter = new AbortController();
    let opened: PagedCells | null = null;
    let timer = 0;
    const open = (failures: number): Promise<void> =>
      PagedCells.open(
        httpCellSource(
          getGetCellSummaryUrl(setId),
          (index) => getGetCellChunkUrl(setId, index),
          sameOrigin,
        ),
        { signal: aborter.signal, onChange: redraw },
      ).then(
        (cells) => {
          if (aborter.signal.aborted) return cells.close();
          opened = cells;
          setPaged(cells);
        },
        (error: unknown) => {
          if (aborter.signal.aborted) return;
          console.error("result set cells failed", error);
          if (failures === 0) failed.current();
          if (failures >= cellRetryLimit) return;
          timer = window.setTimeout(() => void open(failures + 1), cellRetryMs * 2 ** failures);
        },
      );
    void open(0);
    return () => {
      aborter.abort();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      opened?.close();
    };
  }, [setId]);
  return { paged, version };
}

function useCellsBigEnough(
  engine: ViewerEngine,
  paged: PagedCells | null,
  gated: boolean,
  px: number = smallestJudgedPx,
) {
  const cellSize = useMemo(() => {
    if (paged === null || !gated) return 0;
    return paged.detail().size / Math.SQRT2;
  }, [paged, gated]);
  const big = useCallback(
    () => cellSize > 0 && cellSize * 2 ** engine.getCamera().zoom >= px,
    [engine, cellSize, px],
  );
  return useSyncExternalStore(engine.subscribeCamera, big);
}

function useStageClick(
  frame: RefObject<HTMLDivElement | null>,
  engine: ViewerEngine,
  enabled: boolean,
  onClick: (at: { x: number; y: number }) => void,
) {
  const latest = useRef(onClick);
  latest.current = onClick;
  useEffect(() => {
    const stage = frame.current?.closest<HTMLElement>('[data-testid="slide-stage"]');
    if (!enabled || !stage) return;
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
      if (stage.dataset.tool !== "select") return;
      if (
        event.target instanceof Element &&
        event.target.closest('button, a, input, [role="toolbar"], [data-testid="context-bar"]')
      )
        return;
      latest.current(slideAt(engine, stage, event));
    };
    stage.addEventListener("pointerdown", onDown, true);
    stage.addEventListener("pointerup", onUp, true);
    return () => {
      stage.removeEventListener("pointerdown", onDown, true);
      stage.removeEventListener("pointerup", onUp, true);
    };
  }, [engine, enabled, frame]);
}

function SetCells({
  engine,
  module,
  set,
  outlines: outlinesWanted,
  zoomGated,
  paints: classPaints,
  retype,
  focus,
  comments,
  where,
  hover,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  set: ResultSet;
  outlines: boolean;
  zoomGated: boolean;
  paints: readonly ClassPaint[];
  retype: CellRetype | null;
  focus: CellFocus | null;
  comments: CellComments | undefined;
  where: PickPlace;
  hover: SetHoverLook;
}) {
  const { t } = useLingui();
  const { paged, version } = usePagedCells(set.id, () =>
    showUndoToast({ message: t`The cells of ${set.name} could not be loaded. Trying again.` }),
  );
  const { paints, cellsOf, stainKey, panel } = useStainedSet(set, paged, classPaints, where);
  const opacity = useDrawnSetOpacity(set.id);
  const host = useMapHost(engine, set.id);
  const { map } = useSlideMap(engine);
  const mapOn = map === "density" || map === "confidence";
  const hiddenIndexes = useHiddenIndexes(engine, paints);
  const bigEnough = useCellsBigEnough(engine, paged, zoomGated);
  const pagedVisible = useCellsBigEnough(engine, paged, paged?.paged ?? false, lodDensityBelowPx);
  const outlinesShown = outlinesWanted || (zoomGated && bigEnough);
  const { frame, size } = useStageSize();
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const detail = useMemo(() => paged?.detail(), [paged]);
  const drawing = useMemo(
    () =>
      module.createObjectDrawing({
        id: `result-cells-${set.id}`,
        host,
        ...(detail ? { detail } : {}),
      }),
    [module, host, set.id, detail],
  );
  useEffect(() => () => drawing.clear(), [drawing]);
  const [left, top, width, height] = viewportRect(camera, size);
  const outlines =
    outlinesShown &&
    paged !== null &&
    width > 0 &&
    (!paged.paged || (pagedVisible && paged.fits([left, top, left + width, top + height])));
  useEffect(() => {
    if (paged === null || !outlines) return;
    paged
      .show([left, top, left + width, top + height])
      .catch((error: unknown) => console.error("result set cells did not page in", error));
  }, [paged, outlines, left, top, width, height]);
  const [drawn, setDrawn] = useState({ cells: 0, as: "none" });
  const [picked, setPicked] = useState<PickedCell | null>(null);
  useCellCommentObjects(comments, set.id, outlines ? paged : null, picked);
  useEffect(() => {
    if (paged === null || focus === null) return;
    let current = true;
    paged.cell(focus.number).then(
      (cell) => {
        if (!current || cell === null || cell.removed || !focus.claim()) return;
        const ring = Array.from(cell.ring);
        setPicked({
          id: `${set.id}:${cell.number}`,
          number: cell.number,
          typeName: paints[cell.classIndex]?.name ?? null,
          score: cell.score / 255,
          ring,
        });
        const area = outlineArea(ring);
        if (area !== null && !opensAtPlace(engine, focus.object)) void engine.flyToArea(area);
      },
      (error: unknown) => console.error("the searched cell did not load", error),
    );
    return () => {
      current = false;
    };
  }, [paged, focus, set.id, paints, engine]);
  const density = useMemo(() => module.createOverlayController(host), [module, host]);
  useEffect(() => () => density.clear(), [density]);
  const chunkDrawings = useMemo(
    () =>
      new ChunkDrawings<CellChunk>((index) =>
        module.createObjectDrawing({
          id: `result-cells-${set.id}-chunk-${index}`,
          host,
          ...(detail ? { detail } : {}),
        }),
      ),
    [module, host, set.id, detail],
  );
  useEffect(() => () => chunkDrawings.clear(), [chunkDrawings]);
  useEffect(() => {
    const choices = { draw: "outline", colorBy: "class", opacity };
    drawing.setChoices(choices);
    chunkDrawings.setChoices(choices);
  }, [drawing, chunkDrawings, opacity]);
  const loaded = useMemo(
    () =>
      paged === null || paged.paged || !outlines || version < 0
        ? noObjects
        : chunkCells(set.id, cellsOf(paged), paints, hiddenIndexes),
    [paged, outlines, version, set.id, paints, cellsOf, hiddenIndexes],
  );
  const paintsKey = useMemo(() => JSON.stringify(paints), [paints]);
  useEffect(() => {
    if (paged === null || version < 0) return;
    const allHidden = outlines && hiddenIndexes.size > 0 && paged.cache.size > 0;
    if (paged.paged) {
      const chunkedCells = outlines
        ? chunkDrawings.sync(
            paged.cache.chunks(),
            (chunk) =>
              chunkCells(
                set.id,
                cellsOf({ forEachLive: (visit) => paged.forEachLiveIn(chunk, visit) }),
                paints,
                hiddenIndexes,
              ),
            `${paged.edits.version}|${stainKey}|${paintsKey}|${[...hiddenIndexes].join()}`,
          )
        : 0;
      if (!outlines) chunkDrawings.clear();
      const raster = chunkedCells > 0 || allHidden || mapOn ? null : paged.density(hiddenIndexes);
      if (raster === null) density.clear();
      else
        density.set(
          module.createRasterOverlay({
            id: `result-density-${set.id}`,
            kind: "heatmap",
            raster,
            opacity: opacity / 100,
          }),
        );
      drawing.setObjects(noObjects);
      setDrawn(
        raster === null
          ? { cells: chunkedCells, as: "outlines" }
          : { cells: paged.summary.count, as: "density" },
      );
      return;
    }
    const outlined = loaded.length > 0 || allHidden;
    const raster = outlined || mapOn ? null : paged.density(hiddenIndexes);
    if (raster === null) density.clear();
    else
      density.set(
        module.createRasterOverlay({
          id: `result-density-${set.id}`,
          kind: "heatmap",
          raster,
          opacity: opacity / 100,
        }),
      );
    drawing.setObjects(loaded);
    setDrawn(
      outlined
        ? { cells: loaded.length, as: "outlines" }
        : { cells: paged.summary.count, as: "density" },
    );
  }, [
    drawing,
    density,
    chunkDrawings,
    module,
    paged,
    version,
    outlines,
    loaded,
    set.id,
    paints,
    paintsKey,
    cellsOf,
    stainKey,
    opacity,
    hiddenIndexes,
    mapOn,
  ]);
  useEffect(() => {
    if (paged === null) return;
    if (!paged.paged) {
      drawing.setCurrent(picked?.id ?? null);
      return;
    }
    const chunk = picked === null ? null : paged.chunkOfCell(picked.number);
    chunkDrawings.setCurrent(picked === null || chunk === null ? null : { chunk, id: picked.id });
  }, [drawing, chunkDrawings, paged, picked]);
  useSetCellHover(set.id, outlines ? paged : null, paints, hover, hiddenIndexes);
  useStageClick(frame, engine, paged !== null && outlines, (at) => {
    if (paged === null) return;
    const reach = pickSlopScreenPixels / 2 ** engine.getCamera().zoom;
    setPicked(cellAt(set.id, paged, paints, at, reach, hiddenIndexes));
  });
  return (
    <>
      {panel(picked?.number ?? null)}
      {picked === null ? null : (
        <PickedCellCard
          key={picked.id}
          set={set}
          cell={picked}
          where={where}
          retype={retype?.resultSetId === set.id && retype.readOnly !== true ? retype : null}
        />
      )}
      <SetCellsMarker
        frame={frame}
        set={set}
        drawn={drawn}
        resident={paged?.cache.size ?? 0}
        picked={picked}
        opacity={opacity}
      />
    </>
  );
}

export type PickPlace = {
  readonly projectId: string;
  readonly slideId: string;
  readonly inTask: boolean;
};

function PickedShape({ ring, parts, testId }: Shaped & { testId: string }) {
  const shape = thumbPathOfRing(ring, parts);
  if (shape === null) return null;
  return <OutlineShape path={shape} className="size-6 text-fg-dim" testId={testId} />;
}

function InTaskNote({ set, where }: { set: ResultSet; where: PickPlace }) {
  return (
    <div className="grid gap-2" data-testid="picked-in-task-note">
      <p className="text-fg-dim">
        <Trans>Editing and decisions happen in a task.</Trans>
      </p>
      <StartTaskWithSlide
        projectId={where.projectId}
        slideId={where.slideId}
        resultSetId={set.id}
        inTask={where.inTask}
      />
    </div>
  );
}

function PickedRegionCard({
  set,
  region,
  where,
}: {
  set: ResultSet;
  region: PickedRegion;
  where: PickPlace;
}) {
  const { t } = useLingui();
  const scoreHidden = useScoreHidden();
  const card = (
    <Zone dense data-testid="picked-region" data-region={region.id}>
      <h3 className="flex items-center gap-2 font-medium text-fg">
        <PickedShape ring={region.ring} parts={region.parts} testId="picked-region-outline" />
        <span className="truncate">
          <Trans>Region {region.number}</Trans>
        </span>
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-fg-dim">
        <dt>
          <Trans>ID</Trans>
        </dt>
        <dd className="text-fg" data-testid="picked-region-id">
          {region.id}
        </dd>
        <dt>
          <Trans>Type</Trans>
        </dt>
        <dd className="text-fg" data-testid="picked-region-type">
          {region.typeName ?? t`No type`}
        </dd>
        {region.score === null || scoreHidden ? null : (
          <>
            <dt>
              <Trans>Score</Trans>
            </dt>
            <dd className="text-fg" data-testid="picked-region-score">
              {region.score.toFixed(2)}
            </dd>
          </>
        )}
        <dt>
          <Trans>Result set</Trans>
        </dt>
        <dd className="truncate text-fg">{set.name}</dd>
      </dl>
      <InTaskNote set={set} where={where} />
    </Zone>
  );
  return (
    <>
      <DockCard section="objects" order={0}>
        {card}
      </DockCard>
      {useDocked() ? (
        <DockCard section="display" order={0}>
          {card}
        </DockCard>
      ) : null}
    </>
  );
}

function PickedCellCard({
  set,
  cell,
  retype,
  where,
}: {
  set: ResultSet;
  cell: PickedCell;
  retype: CellRetype | null;
  where: PickPlace;
}) {
  const { t } = useLingui();
  const scoreHidden = useScoreHidden();
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed === null ? cell : { ...cell, typeName: typed };
  const card = (
    <Zone dense data-testid="picked-cell" data-cell={cell.id}>
      <h3 className="flex items-center gap-2 font-medium text-fg">
        <PickedShape ring={cell.ring} testId="picked-cell-outline" />
        <span className="truncate">
          <Trans>Cell {cell.number}</Trans>
        </span>
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-fg-dim">
        <dt>
          <Trans>ID</Trans>
        </dt>
        <dd className="text-fg" data-testid="picked-cell-id">
          {cell.id}
        </dd>
        <dt>
          <Trans>Type</Trans>
        </dt>
        <dd className="text-fg" data-testid="picked-cell-type">
          {shown.typeName ?? t`No type`}
        </dd>
        {scoreHidden ? null : (
          <>
            <dt>
              <Trans>Score</Trans>
            </dt>
            <dd className="text-fg" data-testid="picked-cell-score">
              {cell.score.toFixed(2)}
            </dd>
          </>
        )}
        <dt>
          <Trans>Result set</Trans>
        </dt>
        <dd className="truncate text-fg">{set.name}</dd>
      </dl>
      {retype !== null ? (
        <RetypeAiCell retype={retype} cell={shown} onTyped={setTyped} />
      ) : where.inTask ? (
        <p className="text-fg-dim">
          <Trans>To change it, edit this cell in an annotate task.</Trans>
        </p>
      ) : (
        <InTaskNote set={set} where={where} />
      )}
    </Zone>
  );
  return (
    <>
      <DockCard section="objects" order={0}>
        {card}
      </DockCard>
      {useDocked() ? (
        <DockCard section="display" order={0}>
          {card}
        </DockCard>
      ) : null}
    </>
  );
}

function pickedCentreOf(picked: PickedCell | null): string {
  const area = outlineArea(picked?.ring);
  return area === null ? "" : `${area.x + area.width / 2},${area.y + area.height / 2}`;
}

function SetCellsMarker({
  frame,
  set,
  drawn,
  resident,
  picked,
  opacity,
}: {
  frame: RefObject<HTMLDivElement | null>;
  set: ResultSet;
  drawn: { cells: number; as: string };
  resident: number;
  picked: PickedCell | null;
  opacity: number;
}) {
  return (
    <div
      ref={frame}
      className="pointer-events-none invisible absolute inset-0"
      data-picked={picked?.id ?? ""}
      data-picked-centre={pickedCentreOf(picked)}
      data-testid="result-set-cells"
      data-set={set.id}
      data-cells={drawn.cells}
      data-drawn={drawn.as}
      data-resident={resident}
      data-opacity={opacity}
    />
  );
}

function SetRegions({
  engine,
  module,
  set,
  paints,
  where,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  set: ResultSet;
  paints: readonly ClassPaint[];
  where: PickPlace;
}) {
  const { frame, size } = useStageSize();
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const paged = set.region_count > regionPageLimit;
  const box = regionBox(viewportRect(camera, size));
  const params = paged && size.width > 0 ? box : undefined;
  const page = okData(
    useListResultSetRegions(set.id, params, { query: { enabled: !paged || size.width > 0 } }).data,
  );
  const [kept, setKept] = useState<ReadonlyMap<number, SetRegion>>(new Map());
  useEffect(() => {
    if (page !== undefined) setKept((before) => mergeRegions(before, page.regions));
  }, [page]);
  const host = useMapHost(engine, set.id);
  const drawing = useMemo(
    () => module.createObjectDrawing({ id: `result-regions-${set.id}`, host }),
    [module, host, set.id],
  );
  useEffect(() => () => drawing.clear(), [drawing]);
  const hiddenIndexes = useHiddenIndexes(engine, paints);
  const regions = useMemo(
    () => setRegions(set.id, [...kept.values()], paints, hiddenIndexes),
    [kept, set.id, paints, hiddenIndexes],
  );
  const opacity = useDrawnSetOpacity(set.id);
  useEffect(() => {
    drawing.setChoices({ draw: "outline", colorBy: "class", opacity });
    drawing.setObjects(regions);
  }, [drawing, regions, opacity]);
  const [picked, setPicked] = useState<PickedRegion | null>(null);
  const tables = useContext(RegionTables);
  const [pointed, setPointed] = useState<number | null>(null);
  const marked = pointed ?? picked?.number ?? null;
  useEffect(() => {
    drawing.setCurrent(marked === null ? null : `${set.id}:region:${marked}`);
  }, [drawing, set.id, marked]);
  const [awaited, setAwaited] = useState<number | null>(null);
  useEffect(() => {
    const region = awaited === null ? undefined : kept.get(awaited);
    if (region === undefined) return;
    setPicked(pickedRegionOf(set.id, region, paints));
    setAwaited(null);
  }, [awaited, kept, set.id, paints]);
  const point = useCallback((row: RegionMeasurement | null) => setPointed(row?.number ?? null), []);
  useStageClick(frame, engine, kept.size > 0, (at) =>
    setPicked(regionAt(set.id, [...kept.values()], paints, at, hiddenIndexes)),
  );
  return (
    <>
      {picked === null ? null : (
        <PickedRegionCard key={picked.id} set={set} region={picked} where={where} />
      )}
      {tables?.open === set.id ? (
        <Suspense fallback={null}>
          <StageRegionTable
            resultSetId={set.id}
            selected={awaited ?? picked?.number ?? null}
            onPoint={point}
            onPick={(row) => {
              void engine.flyToArea(row);
              setAwaited(row.number);
            }}
            onClose={() => tables.toggle(set.id)}
          />
        </Suspense>
      ) : null}
      <SetRegionsMarker
        frame={frame}
        set={set}
        regions={regions.length}
        paged={paged}
        box={params === undefined ? "" : `${box.left},${box.top},${box.right},${box.bottom}`}
        truncated={page?.truncated ?? false}
        picked={picked?.id ?? ""}
        marked={marked}
        opacity={opacity}
      />
    </>
  );
}

function SetRegionsMarker({
  frame,
  set,
  regions,
  paged,
  box,
  truncated,
  picked,
  marked,
  opacity,
}: {
  frame: RefObject<HTMLDivElement | null>;
  set: ResultSet;
  regions: number;
  paged: boolean;
  box: string;
  truncated: boolean;
  picked: string;
  marked: number | null;
  opacity: number;
}) {
  return (
    <div
      ref={frame}
      className="pointer-events-none invisible absolute inset-0"
      data-picked={picked}
      data-marked={marked ?? undefined}
      data-testid="result-set-regions"
      data-set={set.id}
      data-regions={regions}
      data-paged={paged}
      data-box={box}
      data-opacity={opacity}
      data-truncated={truncated}
    />
  );
}

function ResultSetLayer({
  engine,
  module,
  set,
  inTask,
  shown,
  retype = null,
  focus = null,
  commentSlide,
  where,
  hover,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  set: ResultSet;
  inTask: boolean;
  shown: boolean;
  retype?: CellRetype | null;
  focus?: CellFocus | null;
  commentSlide?: string | undefined;
  where: PickPlace;
  hover: SetHoverLook;
}) {
  const paints = useSetPaints(set.id);
  useNamedClasses(
    engine,
    `set:${set.id}`,
    shown && !(inTask && retype !== null) ? paints.flatMap((paint) => paint?.name ?? []) : [],
  );
  if (!shown) return null;
  const taskSet = retype?.resultSetId === set.id;
  return (
    <>
      {(set.cell_count ?? 0) > 0 ? (
        <SetCells
          engine={engine}
          module={module}
          set={set}
          outlines={!inTask || taskSet}
          zoomGated={inTask && !taskSet}
          paints={paints}
          retype={retype}
          focus={focus}
          comments={commentSlide === undefined ? undefined : { slideId: commentSlide }}
          where={where}
          hover={hover}
        />
      ) : null}
      {!inTask && (set.region_count ?? 0) > 0 ? (
        <SetRegions engine={engine} module={module} set={set} paints={paints} where={where} />
      ) : null}
    </>
  );
}

type SetsProps = {
  engine: ViewerEngine;
  module: ViewerModule;
  slideId: string;
  projectId: string;
  inTask?: boolean;
  retype?: CellRetype | null;
  focusObject?: string | undefined;
  chosenSetId?: string | undefined;
  onShownSets?: ((ids: readonly string[]) => void) | undefined;
};

type CellFocus = {
  readonly object: string;
  readonly number: number;
  readonly claim: () => boolean;
};

function SetCard({
  engine,
  set,
  on,
  locked,
  downloadable,
  legend,
  regions,
  onToggle,
}: {
  engine: ViewerEngine;
  set: ResultSet;
  on: boolean;
  locked: string | undefined;
  downloadable: boolean;
  legend: boolean;
  regions: boolean;
  onToggle: () => void;
}) {
  const { t } = useLingui();
  const tables = useContext(RegionTables);
  return (
    <InspectorCard
      role="group"
      className="grid gap-2"
      aria-label={set.name}
      data-testid="result-set-card"
      data-set={set.id}
    >
      <div className="flex min-w-0 items-center gap-2">
        <label
          data-testid="result-set-toggle"
          data-shown={on || undefined}
          title={locked ?? set.name}
          className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 bg-chrome-2 py-1 pr-3.5 text-caption font-medium text-fg has-disabled:cursor-not-allowed has-disabled:text-fg-dim"
        >
          <span className="min-w-0 truncate">{set.name}</span>
          <Switch
            size="sm"
            checked={on}
            disabled={locked !== undefined}
            aria-label={t`Show ${set.name}`}
            onCheckedChange={onToggle}
          />
        </label>
        {downloadable ? <ResultSetDownloadMenu set={set} compact /> : null}
      </div>
      {on ? <SetOpacity set={set} /> : null}
      {on && legend ? <ClassLegend engine={engine} set={set} /> : null}
      {on && regions && tables !== null && (set.region_count ?? 0) > 0 ? (
        <TableToggle
          open={tables.open === set.id}
          aria-label={t`Region table of ${set.name}`}
          onToggle={() => tables.toggle(set.id)}
        >
          <Trans>Region table</Trans>
        </TableToggle>
      ) : null}
    </InspectorCard>
  );
}

function OwnReviewCard({
  on,
  locked,
  onToggle,
}: {
  on: boolean;
  locked: string | undefined;
  onToggle: (on: boolean) => void;
}) {
  const { t } = useLingui();
  return (
    <InspectorCard role="group" aria-label={t`Your review`} data-testid="own-review-card">
      <label
        title={locked ?? t`Your corrected outlines and the areas you added`}
        className="flex min-w-0 cursor-pointer items-center justify-between gap-2 bg-chrome-2 py-1 pr-3.5 text-caption font-medium text-fg has-disabled:cursor-not-allowed has-disabled:text-fg-dim"
      >
        <span className="min-w-0 truncate">
          <Trans>Your review</Trans>
        </span>
        <Switch
          size="sm"
          checked={on}
          disabled={locked !== undefined}
          aria-label={t`Show Your review`}
          onCheckedChange={onToggle}
        />
      </label>
    </InspectorCard>
  );
}

function SetToggles({
  engine,
  own,
  sets,
  shown,
  locked,
  downloadable = false,
  legends = true,
  regions = true,
  onToggle,
}: {
  engine: ViewerEngine;
  own?: ReactNode;
  sets: readonly ResultSet[];
  shown: (id: string) => boolean;
  locked?: string | undefined;
  downloadable?: boolean;
  legends?: boolean;
  regions?: boolean;
  onToggle: (id: string) => void;
}) {
  const { t } = useLingui();
  if (sets.length === 0 && own === undefined) return null;
  return (
    <DockCard section="sets" order={1}>
      <section
        className="grid gap-1.5"
        aria-label={t`Result sets`}
        data-testid="result-set-toggles"
      >
        {own}
        {sets.map((set) => (
          <SetCard
            key={set.id}
            engine={engine}
            set={set}
            on={shown(set.id)}
            locked={locked}
            downloadable={downloadable}
            legend={legends}
            regions={regions}
            onToggle={() => onToggle(set.id)}
          />
        ))}
        {locked === undefined ? null : (
          <small className="text-caption text-fg-dim" data-testid="result-sets-locked">
            {locked}
          </small>
        )}
      </section>
    </DockCard>
  );
}

function drawableSets(sets: readonly ResultSet[], inTask: boolean) {
  return sets.filter(
    (set) =>
      set.status === "ready" && ((set.cell_count ?? 0) > 0 || (!inTask && set.region_count > 0)),
  );
}

function SlideResultSets({
  engine,
  module,
  slideId,
  projectId,
  inTask = false,
  retype = null,
  focusObject,
  chosenSetId,
  onShownSets,
}: SetsProps) {
  const claimed = useRef<string | null>(null);
  const hover = { hidden: false, confidence: useReviewConfidence() };
  const number = cellNumberOf(focusObject);
  const focus = useMemo(
    (): CellFocus | null =>
      number === null || focusObject === undefined
        ? null
        : {
            object: focusObject,
            number,
            claim: () => {
              if (claimed.current === focusObject) return false;
              claimed.current = focusObject;
              return true;
            },
          },
    [number, focusObject],
  );
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const drawable = drawableSets(okData(useListSlideResultSets(slideId).data) ?? [], inTask);
  const chosen = chosenAmong(drawable, chosenSetId);
  const isShown = (id: string) => toggled.get(id) ?? shownByDefault(chosen, id);
  const toggle = (id: string) =>
    setToggled((before) =>
      new Map(before).set(id, !(before.get(id) ?? shownByDefault(chosen, id))),
    );
  const shownKey = drawable
    .filter((set) => isShown(set.id))
    .map((set) => set.id)
    .join(",");
  useEffect(() => {
    onShownSets?.(shownKey === "" ? [] : shownKey.split(","));
  }, [shownKey, onShownSets]);
  return (
    <RegionTableScope>
      {drawable.map((set) => (
        <ResultSetLayer
          key={set.id}
          engine={engine}
          module={module}
          set={set}
          inTask={inTask}
          shown={isShown(set.id)}
          retype={retype}
          focus={focus}
          commentSlide={slideId}
          where={{ projectId, slideId, inTask }}
          hover={hover}
        />
      ))}
      <SetMaps
        engine={engine}
        module={module}
        slideId={slideId}
        shown={drawable.filter((set) => isShown(set.id))}
      />
      <SetToggles
        engine={engine}
        sets={drawable}
        shown={isShown}
        downloadable={!inTask}
        legends={!inTask}
        regions={!inTask}
        onToggle={toggle}
      />
    </RegionTableScope>
  );
}

function ReviewResultSets({
  engine,
  module,
  slideId,
  projectId,
  taskId,
}: SetsProps & { taskId: string }) {
  const myDisplay = useMyDisplay(taskId);
  const task = okData(useGetReviewTask(taskId).data);
  const display = useMemo(
    () => (myDisplay ? taskDisplayView(myDisplay, task?.code ?? "") : undefined),
    [myDisplay, task?.code],
  );
  const choice = useDisplayChoice({ taskId, display, myDisplay });
  const confidence = useReviewConfidence();
  const told = okData(useListReviewObjects(taskId, slideId).data)?.claim_hidden;
  const hover = { hidden: told ?? !showsClaim(toReviewStyle(task?.decision)), confidence };
  const taskSetId = task?.slides.find((item) => item.slide_id === slideId)?.result_set_id;
  const drawable = drawableSets(okData(useListSlideResultSets(slideId).data) ?? [], false);
  const others = drawable.filter((set) => set.id !== taskSetId);
  const lock = myDisplay?.task.locks?.["other-sets"];
  const lockText = (reason: string | null | undefined) =>
    reason === undefined || reason === null
      ? undefined
      : `Locked by ${task?.code ?? "the task"}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`;
  const locked = lockText(lock);
  const heatmapOff = (myDisplay?.task.defaults?.heatmap ?? 0) === 0;
  const kept = shownSetsOf(myDisplay?.settings);
  const shown = (id: string) => locked === undefined && (kept[id] ?? false);
  return (
    <RegionTableScope>
      {others.map((set) => (
        <ResultSetLayer
          key={set.id}
          engine={engine}
          module={module}
          set={set}
          inTask={false}
          shown={shown(set.id)}
          where={{ projectId, slideId, inTask: true }}
          hover={hover}
        />
      ))}
      <SetMaps
        engine={engine}
        module={module}
        slideId={slideId}
        taskId={taskId}
        shown={others.filter((set) => shown(set.id))}
        own={drawable.find((set) => set.id === taskSetId)}
        heatmapLock={heatmapOff ? lockText(myDisplay?.task.locks?.heatmap) : undefined}
      />
      <SetToggles
        engine={engine}
        own={
          <OwnReviewCard
            on={kept[reviewedSetKey] ?? true}
            locked={locked}
            onToggle={(on) => choice.showSet(reviewedSetKey, on)}
          />
        }
        sets={others}
        shown={shown}
        locked={locked}
        onToggle={(id) => choice.showSet(id, !shown(id))}
      />
    </RegionTableScope>
  );
}

function useOpenings(told: boolean | undefined): number {
  const [seen, setSeen] = useState({ told, openings: 0 });
  if (told !== undefined && told !== seen.told) {
    const opened = seen.told === true && !told;
    setSeen({ told, openings: seen.openings + (opened ? 1 : 0) });
  }
  return seen.openings;
}

function TaskResultSets(props: SetsProps & { taskId: string }) {
  const told = okData(useListReviewObjects(props.taskId, props.slideId).data)?.claim_hidden;
  return <ReviewResultSets key={useOpenings(told)} {...props} />;
}

export function StageResultCells({
  reviewTaskId,
  ...props
}: SetsProps & { reviewTaskId?: string | undefined }) {
  return (
    <>
      <ClassKeys engine={props.engine} />
      {reviewTaskId === undefined ? (
        <SlideResultSets {...props} />
      ) : (
        <TaskResultSets {...props} taskId={reviewTaskId} />
      )}
    </>
  );
}
