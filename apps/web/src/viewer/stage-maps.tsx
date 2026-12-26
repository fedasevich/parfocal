import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetCellSummaryUrl,
  type SlideResultStats,
  useGetSlideResultStats,
  useListReviewObjects,
} from "@parfocal/api-client";
import { InspectorCard } from "@parfocal/ui/components/inspector";
import {
  SwipeHandle,
  ViewPicker,
  VizKey,
  VizLegend,
  VizRamp,
} from "@parfocal/ui/components/visualize";
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { shapedOf } from "../annotations/shape-parts.ts";
import { okData } from "../screens/placeholder.tsx";
import { useDisplayDefaults } from "../shell/display-defaults.ts";
import { DockCard } from "./inspector-slots.tsx";
import type { ViewerModule } from "./magnification-control.tsx";
import {
  changeMap,
  clampSplit,
  isSwipe,
  type SlideMap,
  splitAfterKey,
  swipeStart,
  taskSide,
  useSlideMap,
} from "./slide-maps.ts";
import { useScoreHidden } from "./use-score-hidden.ts";
import {
  type AgreementKind,
  agreementSafeColours,
  type CellField,
  type FieldMapKind,
  fetchBytes,
  type ViewerEngine,
} from "./viewer-engine.ts";

export type MapSet = { readonly id: string; readonly name: string; readonly cells: number };

type StageMapsProps = {
  engine: ViewerEngine;
  module: ViewerModule;
  slideId: string;
  taskId?: string | undefined;
  mapped: MapSet | undefined;
  shown: readonly MapSet[];
  heatmapLock?: string | undefined;
  reviewsSet?: boolean;
  hidden: readonly number[];
};

type Loaded =
  | { readonly state: "loading" | "failed" | "no-scores" | "scores-hidden" }
  | { readonly state: "ready"; readonly field: CellField };

const sameOrigin: typeof fetch = (input, init) =>
  fetch(input, { ...init, credentials: "same-origin" });

const squareMicronsPerMm = 1_000_000;

const legendLook = "w-full shadow-none";

function useCellField(
  module: ViewerModule,
  kind: FieldMapKind,
  setId: string,
  hiddenKey: string,
): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    const aborter = new AbortController();
    const load = async (): Promise<Loaded> => {
      const bytes = await fetchBytes(getGetCellSummaryUrl(setId), sameOrigin, aborter.signal);
      const summary = module.readCellSummary(await module.decodePfc(bytes));
      if (kind === "confidence" && summary.scoresHidden) return { state: "scores-hidden" };
      if (kind === "confidence" && !module.hasScores(summary)) return { state: "no-scores" };
      const hidden = JSON.parse(hiddenKey) as number[];
      const field = await module.cellFieldInWorker(
        module.fieldCellsOf(summary, kind, hidden),
        aborter.signal,
      );
      return field === null ? { state: "failed" } : { state: "ready", field };
    };
    setLoaded({ state: "loading" });
    load().then(
      (next) => {
        if (!aborter.signal.aborted) setLoaded(next);
      },
      (error: unknown) => {
        if (aborter.signal.aborted) return;
        console.error("the map of the cells failed", error);
        setLoaded({ state: "failed" });
      },
    );
    return () => aborter.abort();
  }, [module, kind, setId, hiddenKey]);
  return loaded;
}

function MapNote({ state }: { state: Loaded["state"] }) {
  if (state === "loading") return <Trans>Making the map from the saved cells.</Trans>;
  if (state === "no-scores") return <Trans>This result has no scores to map.</Trans>;
  if (state === "scores-hidden") return <Trans>Your task hides the confidence.</Trans>;
  if (state === "failed") return <Trans>The map could not be made from this result.</Trans>;
  return null;
}

function CellFieldMap({
  engine,
  module,
  kind,
  set,
  hidden,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  kind: FieldMapKind;
  set: MapSet;
  hidden: readonly number[];
}) {
  const { t } = useLingui();
  const { heatmapOpacity } = useDisplayDefaults();
  const loaded = useCellField(module, kind, set.id, JSON.stringify(hidden));
  const field = loaded.state === "ready" ? loaded.field : null;
  const overlays = useMemo(() => module.createOverlayController(engine), [module, engine]);
  useEffect(() => () => overlays.clear(), [overlays]);
  const overlay = useMemo(
    () =>
      field === null
        ? null
        : module.createFieldMapOverlay(kind, { id: `cell-map-${kind}`, grid: field.grid }),
    [module, kind, field],
  );
  useEffect(() => {
    overlays.clear();
    if (overlay !== null) overlays.set({ ...overlay, opacity: heatmapOpacity / 100 });
  }, [overlays, overlay, heatmapOpacity]);
  const microns = engine.getSlide()?.micronsPerPixel ?? null;
  const top =
    field === null || microns === null
      ? null
      : Math.round((field.topPerSquarePixel * squareMicronsPerMm) / microns ** 2);
  const setName = set.name;
  return (
    <VizLegend
      className={legendLook}
      data-testid="map-legend"
      data-map={kind}
      data-state={loaded.state}
      kind={kind === "density" ? t`Cell density` : t`Confidence`}
      title={kind === "density" ? t`Cells per mm²` : t`How sure the AI is`}
      note={loaded.state === "ready" ? setName : <MapNote state={loaded.state} />}
    >
      <VizRamp
        ramp={kind}
        labels={
          kind === "confidence"
            ? [t`Unsure`, "0.5", t`Sure`]
            : top === null
              ? [t`Few`, "", t`Many`]
              : ["0", String(Math.round(top / 2)), `${top}+`]
        }
      />
    </VizLegend>
  );
}

type AgreementRow = { readonly object: string; readonly kind: AgreementKind };

const cueOfAi = { both: "both", ai_only: "only-a", reviewer_only: "only-b" } as const;
const cueOfReviewers = { same: "both", split: "only-a", unsure: "only-b" } as const;

function rowsOf(stats: SlideResultStats | undefined, map: SlideMap): AgreementRow[] {
  if (map === "ai-agreement") {
    return (stats?.ai_vs_reviewed.objects ?? []).map((row) => ({
      object: row.object,
      kind: cueOfAi[row.agreement],
    }));
  }
  return (stats?.reviewers.objects ?? []).map((row) => ({
    object: row.object,
    kind: cueOfReviewers[row.agreement],
  }));
}

const hexOf = (kind: AgreementKind) => `rgb(${agreementSafeColours[kind].slice(0, 3).join(" ")})`;

function AgreementMap({
  engine,
  module,
  taskId,
  slideId,
  map,
  rows,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  taskId: string;
  slideId: string;
  map: "ai-agreement" | "reviewer-agreement";
  rows: readonly AgreementRow[];
}) {
  const { t } = useLingui();
  const objects = okData(useListReviewObjects(taskId, slideId).data);
  const overlays = useMemo(() => module.createOverlayController(engine), [module, engine]);
  useEffect(() => () => overlays.clear(), [overlays]);
  const drawn = useMemo(() => {
    const shapes = new Map(
      [...(objects?.objects ?? []), ...(objects?.added ?? [])].map((item) => [
        item.object,
        shapedOf(item),
      ]),
    );
    return module.agreementOverlays({
      id: "agreement-map",
      kind: "human-annotations",
      objects: rows.flatMap(({ object, kind }) => {
        const shape = shapes.get(object);
        return shape === undefined || shape.ring.length < 6
          ? []
          : [{ id: object, ...shape, agreement: kind }];
      }),
    });
  }, [module, objects, rows]);
  useEffect(() => {
    overlays.clear();
    for (const overlay of drawn.overlays) overlays.set(overlay);
  }, [overlays, drawn]);
  const ai = map === "ai-agreement";
  const count = (kind: AgreementKind) => rows.filter((row) => row.kind === kind).length;
  return (
    <VizLegend
      className={legendLook}
      data-testid="map-legend"
      data-map={map}
      data-state="ready"
      kind={t`Agreement`}
      title={ai ? t`AI and reviewed` : t`Between reviewers`}
    >
      <VizKey
        color={hexOf("both")}
        label={ai ? t`AI and reviewer agree` : t`Same decision`}
        count={count("both")}
      />
      <VizKey
        color={hexOf("only-a")}
        cue="dashed"
        label={ai ? t`AI only, reviewer disagreed` : t`Different decisions`}
        count={count("only-a")}
      />
      <VizKey
        color={hexOf("only-b")}
        cue="double"
        label={ai ? t`Added by a reviewer` : t`One reviewer is unsure`}
        count={count("only-b")}
      />
    </VizLegend>
  );
}

function SwipeDivider({ engine, line }: { engine: ViewerEngine; line: { at: number } }) {
  const { t } = useLingui();
  const [split, setSplit] = useState(line.at);
  const marker = useRef<ReturnType<ViewerEngine["registerOverlay"]> | null>(null);
  useEffect(() => {
    const registration = engine.registerOverlay({ id: "swipe-line", order: 0 });
    marker.current = registration;
    return () => registration.unregister();
  }, [engine]);
  const moveTo = (next: number) => {
    line.at = next;
    setSplit(next);
    marker.current?.update({ id: "swipe-line", order: 0 });
  };
  const follow = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.parentElement?.getBoundingClientRect();
    if (box !== undefined && box.width > 0) {
      moveTo(clampSplit((event.clientX - box.left) / box.width));
    }
  };
  return (
    <SwipeHandle
      data-testid="swipe-divider"
      role="slider"
      tabIndex={0}
      aria-label={t`Swipe line between the two sets`}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(split * 100)}
      className="pointer-events-auto z-10 cursor-col-resize touch-none before:absolute before:inset-y-0 before:-inset-x-3 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent-fill"
      style={{ left: `${split * 100}%` }}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        follow(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event);
      }}
      onKeyDown={(event) => {
        const next = splitAfterKey(split, event.key, event.shiftKey);
        if (next === null) return;
        event.preventDefault();
        event.stopPropagation();
        moveTo(next);
      }}
    />
  );
}

export function StageMaps({
  engine,
  module,
  slideId,
  taskId,
  mapped,
  shown,
  heatmapLock,
  reviewsSet = false,
  hidden,
}: StageMapsProps) {
  const { t } = useLingui();
  const { map, pair } = useSlideMap(engine);
  const scoreHidden = useScoreHidden();
  const stats = okData(
    useGetSlideResultStats(taskId ?? "", slideId, { query: { enabled: taskId !== undefined } })
      .data,
  );
  const [first, second] = shown;
  const [host, setHost] = useState<HTMLElement | null>(null);
  const probe = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    setHost(probe.current?.closest<HTMLElement>('[data-testid="slide-stage"]') ?? null);
  }, []);
  const reason = (map: SlideMap): string | undefined => {
    if (map === "density") return heatmapLock;
    if (map === "confidence") {
      return heatmapLock ?? (scoreHidden ? t`The confidence is hidden for you.` : undefined);
    }
    if (map === "swipe-task" && first === undefined) return t`Switch on another result set first.`;
    if (map === "swipe" && second === undefined) return t`Switch on two result sets first.`;
    if (map === "ai-agreement" && rowsOf(stats, map).length === 0) {
      return t`Shows once an object has a decision.`;
    }
    if (map === "reviewer-agreement" && (stats?.reviewers.user_ids.length ?? 0) < 2) {
      return t`Shows after you and another reviewer submit.`;
    }
    return undefined;
  };
  const options: { value: SlideMap; label: string }[] = [
    { value: "objects", label: t`Objects only` },
    ...(mapped === undefined
      ? []
      : [
          { value: "density" as const, label: t`Cell density` },
          { value: "confidence" as const, label: t`Confidence map` },
        ]),
    ...(taskId === undefined
      ? []
      : [
          { value: "ai-agreement" as const, label: t`Agreement, AI and reviewed` },
          { value: "reviewer-agreement" as const, label: t`Agreement between reviewers` },
        ]),
    ...(reviewsSet
      ? [{ value: "swipe-task" as const, label: t`Swipe, set under review and others` }]
      : []),
    { value: "swipe", label: t`Swipe between two sets` },
  ];
  const usable = options.some((item) => item.value === map) && reason(map) === undefined;
  const now: SlideMap = usable ? map : "objects";
  const left = now === "swipe-task" ? { id: taskSide, name: t`The set under review` } : first;
  const right = now === "swipe-task" ? shown : second === undefined ? [] : [second];
  const sidesKey =
    isSwipe(now) && left !== undefined
      ? JSON.stringify([left.id, right.map((set) => set.id)])
      : null;
  useEffect(() => {
    if (now !== map) changeMap(engine, { map: now, pair: null });
    else if (
      sidesKey !== null &&
      (pair === null || JSON.stringify([pair.left, pair.right]) !== sidesKey)
    ) {
      const [leftId, rightIds] = JSON.parse(sidesKey) as [string, string[]];
      const line = pair?.line ?? { at: swipeStart };
      changeMap(engine, { map: now, pair: { left: leftId, right: rightIds, line } });
    }
  }, [engine, now, map, pair, sidesKey]);
  const rows = useMemo(() => rowsOf(stats, now), [stats, now]);
  const leftName = left?.name ?? "";
  const rightName = right.map((set) => set.name).join(", ");
  const nothingToMap = mapped === undefined && taskId === undefined && second === undefined;
  return (
    <>
      <span ref={probe} hidden />
      {nothingToMap ? null : (
        <DockCard section="ai" order={0}>
          <InspectorCard className="grid gap-2" data-testid="map-views">
            <ViewPicker
              views={options.map((item) => {
                const lockedReason = reason(item.value);
                return { ...item, ...(lockedReason === undefined ? {} : { lockedReason }) };
              })}
              value={now}
              onValueChange={(next) => changeMap(engine, { map: next as SlideMap, pair: null })}
            />
            {(now === "density" || now === "confidence") && mapped !== undefined ? (
              <CellFieldMap
                key={`${now}-${mapped.id}`}
                engine={engine}
                module={module}
                kind={now}
                set={mapped}
                hidden={hidden}
              />
            ) : null}
            {(now === "ai-agreement" || now === "reviewer-agreement") && taskId !== undefined ? (
              <AgreementMap
                engine={engine}
                module={module}
                taskId={taskId}
                slideId={slideId}
                map={now}
                rows={rows}
              />
            ) : null}
            {isSwipe(now) ? (
              <VizLegend
                className={legendLook}
                data-testid="map-legend"
                data-map={now}
                data-state="ready"
                kind={t`Swipe`}
                title={now === "swipe-task" ? t`Your task and other sets` : t`Two sets, one view`}
                note={<Trans>Drag the line, or focus it and use the arrow keys.</Trans>}
              >
                <span className="text-fg-dim">
                  <Trans>Left: {leftName}</Trans>
                </span>
                <span className="text-fg-dim">
                  <Trans>Right: {rightName}</Trans>
                </span>
              </VizLegend>
            ) : null}
          </InspectorCard>
        </DockCard>
      )}
      {isSwipe(now) && pair !== null && host !== null
        ? createPortal(<SwipeDivider engine={engine} line={pair.line} />, host)
        : null}
    </>
  );
}
