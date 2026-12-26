import type { ReviewObject } from "@parfocal/api-client";
import { CellCluster } from "@parfocal/ui/components/cells-panel";
import { memo, useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { isPlaced } from "../annotations/shape-parts.ts";
import {
  confidenceChip,
  percentText,
  type ReviewConfidence,
} from "../screens/review/ai-wording.ts";
import { addToSplit, type Count, emptySplit } from "../screens/review/decision-mapping.ts";
import { reviewedSetKey, shownSetsOf } from "../screens/review/display-model.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { smallestJudgedPx } from "./calm-camera.ts";
import { CurrentMark, type Ring } from "./current-mark.tsx";
import { useHiddenObjects } from "./hidden-classes.ts";
import { outlineArea } from "./stage-geometry.ts";
import { chipTop, placeTags } from "./tag-spots.ts";
import type { ViewerEngine } from "./viewer-engine.ts";
import { WholeSlideButton } from "./whole-slide-button.tsx";

export const sampleChipBelowPx = 7;
const chipHeightPx = 50;
const nothingKept = { top: 0, bottom: 0 };
const guidedKept = { top: 56, bottom: 64 };
const wholeSlideMarginZoom = 0.5;

const pointCellSize = 32;

type Box = { left: number; top: number; right: number; bottom: number };

function boxOf(outline: readonly number[]): Box {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (let index = 0; index + 1 < outline.length; index += 2) {
    const x = outline[index] ?? 0;
    const y = outline[index + 1] ?? 0;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

export type SampleCells = { box: Box; cellSize: number; ids: readonly string[] };

export function sampleOf(objects: readonly ReviewObject[]): SampleCells | null {
  const boxes = objects.flatMap((item) =>
    item.kind === "cell" && item.outline && isPlaced("cell", item.outline)
      ? [{ id: item.object, box: boxOf(item.outline) }]
      : [],
  );
  if (boxes.length === 0) return null;
  const sizes = boxes
    .map(({ box }) => Math.max(box.right - box.left, box.bottom - box.top) || pointCellSize)
    .sort((a, b) => a - b);
  return {
    ids: boxes.map((item) => item.id),
    cellSize: sizes[Math.floor(sizes.length / 2)] ?? 0,
    box: {
      left: Math.min(...boxes.map(({ box }) => box.left)),
      top: Math.min(...boxes.map(({ box }) => box.top)),
      right: Math.max(...boxes.map(({ box }) => box.right)),
      bottom: Math.max(...boxes.map(({ box }) => box.bottom)),
    },
  };
}

export function useSampleCollapsed(engine: ViewerEngine, sample: SampleCells | null) {
  const cellSize = sample?.cellSize ?? 0;
  const collapsed = useCallback(
    () => cellSize > 0 && cellSize * 2 ** engine.getCamera().zoom < sampleChipBelowPx,
    [engine, cellSize],
  );
  return useSyncExternalStore(engine.subscribeCamera, collapsed);
}

export function useCellsBigEnough(engine: ViewerEngine, sample: SampleCells | null) {
  const cellSize = sample?.cellSize ?? 0;
  const big = useCallback(
    () => cellSize > 0 && cellSize * 2 ** engine.getCamera().zoom >= smallestJudgedPx,
    [engine, cellSize],
  );
  return useSyncExternalStore(engine.subscribeCamera, big);
}

type Size = { width: number; height: number };

function useWholeSlideShown(engine: ViewerEngine, size: React.RefObject<Size>) {
  const zoomedIn = useCallback(() => {
    const slide = engine.getSlide();
    const { width, height } = size.current;
    if (slide === null || width <= 0 || height <= 0) return false;
    const fitted = Math.log2(Math.min(width / slide.width, height / slide.height));
    return engine.getCamera().zoom > fitted + wholeSlideMarginZoom;
  }, [engine, size]);
  return useSyncExternalStore(engine.subscribeCamera, zoomedIn);
}

const RegionTag = memo(function RegionTag({
  id,
  label,
  chosen,
  register,
}: {
  id: string;
  label: string;
  chosen: boolean;
  register: (id: string, node: HTMLElement | null, label: string) => void;
}) {
  const attach = useCallback(
    (node: HTMLSpanElement | null) => register(id, node, label),
    [id, label, register],
  );
  return (
    <span
      ref={attach}
      data-testid="region-tag"
      data-object={id}
      data-chosen={chosen || undefined}
      className="absolute top-0 left-0 inline-flex h-5 items-center rounded-full border-[1.5px] border-accent bg-[#1d1d1d] px-[7px] font-mono text-caption font-semibold whitespace-nowrap text-white data-chosen:border-white data-chosen:bg-accent-fill"
    >
      {label}
    </span>
  );
});

type TaggedRegion = { id: string; score: number | null; class_name: string };

function tagText(region: TaggedRegion, confidence: ReviewConfidence) {
  if (region.score === null || confidence === "hidden") return region.id;
  if (confidence === "number") return `${region.id} ${percentText(region.score)}`;
  return `${region.id} ${confidenceChip(region, confidence)?.text ?? ""}`.trim();
}

const RegionTags = memo(function RegionTags({
  regions,
  confidence,
  current,
  register,
}: {
  regions: readonly TaggedRegion[];
  confidence: ReviewConfidence;
  current: string | null;
  register: (id: string, node: HTMLElement | null, label: string) => void;
}) {
  return regions.map((region) => (
    <RegionTag
      key={region.id}
      id={region.id}
      label={tagText(region, confidence)}
      chosen={region.id === current}
      register={register}
    />
  ));
});

type AddedMark = {
  readonly object: string;
  readonly outline?: number[] | null;
};

const noneAdded: readonly AddedMark[] = [];

export function StageSlideMarks({
  engine,
  objects,
  decisionOf,
  confidence,
  sample,
  collapsed,
  current,
  ring,
  commenting = false,
  guided,
  ids = true,
  session,
  onWholeSlide,
}: {
  engine: ViewerEngine;
  objects: readonly ReviewObject[];
  decisionOf: (id: string) => Count | undefined;
  confidence: ReviewConfidence;
  sample: SampleCells | null;
  collapsed: boolean;
  current: string | null;
  ring?: Ring | null;
  commenting?: boolean;
  guided: boolean;
  ids?: boolean;
  session?: Pick<ReviewSession, "added" | "myDisplay" | "style"> | undefined;
  onWholeSlide: (() => void) | null;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const size = useRef<Size>({ width: 0, height: 0 });
  const tags = useRef(new Map<string, HTMLElement>());
  const tagSizes = useRef(new Map<string, Size>());
  const chip = useRef<HTMLButtonElement>(null);
  const hidden = useHiddenObjects(engine);
  const own = shownSetsOf(session?.myDisplay?.settings)[reviewedSetKey] ?? true;
  const added: readonly AddedMark[] = own ? (session?.added ?? noneAdded) : noneAdded;
  const kept = guided ? guidedKept : nothingKept;
  const regions = useMemo(
    (): (TaggedRegion & { box: Box })[] => [
      ...objects.flatMap((item) =>
        !hidden.has(item.object) &&
        !(commenting && item.object === current) &&
        item.kind === "region" &&
        item.outline &&
        item.outline.length >= 6
          ? [
              {
                id: item.object,
                score: item.score,
                class_name: item.class_name,
                box: boxOf(item.outline),
              },
            ]
          : [],
      ),
      ...added.flatMap((item) =>
        item.outline && item.outline.length >= 6 && !item.object.startsWith("C")
          ? [{ id: item.object, score: null, class_name: "", box: boxOf(item.outline) }]
          : [],
      ),
    ],
    [objects, hidden, added, commenting, current],
  );
  const register = useCallback((id: string, node: HTMLElement | null) => {
    if (node === null) {
      tags.current.delete(id);
      tagSizes.current.delete(id);
      return;
    }
    tags.current.set(id, node);
    tagSizes.current.set(id, { width: node.offsetWidth, height: node.offsetHeight });
  }, []);
  const place = useCallback(() => {
    const camera = engine.getCamera();
    const scale = 2 ** camera.zoom;
    const { width, height } = size.current;
    const screen = (x: number, y: number) =>
      [(x - camera.x) * scale + width / 2, (y - camera.y) * scale + height / 2] as const;
    const nodes = regions.flatMap((region) => {
      const node = tags.current.get(region.id);
      return node === undefined ? [] : [{ region, node }];
    });
    const wishes = nodes.map(({ region }) => {
      const [left, top] = screen(region.box.left, region.box.top);
      const [right, bottom] = screen(region.box.right, region.box.bottom);
      const tagSize = tagSizes.current.get(region.id) ?? { width: 0, height: 0 };
      return { id: region.id, region: { left, top, right, bottom }, ...tagSize };
    });
    const first = wishes.filter((wish) => wish.id === current);
    const rest = wishes.filter((wish) => wish.id !== current);
    const placed = placeTags([...first, ...rest], { width, height });
    for (const { region, node } of nodes) {
      const spot = placed.get(region.id);
      node.style.visibility = spot === undefined ? "hidden" : "visible";
      if (spot !== undefined) node.style.transform = `translate(${spot.left}px, ${spot.top}px)`;
    }
    if (chip.current !== null && sample !== null) {
      const [x, y] = screen(
        (sample.box.left + sample.box.right) / 2,
        (sample.box.top + sample.box.bottom) / 2,
      );
      const left = Math.max(0, Math.round(x - 24));
      const top = chipTop(y - chipHeightPx / 2, chipHeightPx, size.current, kept);
      chip.current.style.transform = `translate(${left}px, ${Math.round(top)}px)`;
    }
  }, [engine, regions, sample, current, kept]);
  const wholeShown = useWholeSlideShown(engine, size);
  useEffect(() => {
    const node = frame.current;
    if (node === null) return;
    const measure = () => {
      size.current = { width: node.clientWidth, height: node.clientHeight };
      place();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    const stop = engine.subscribeCamera(place);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [engine, place]);
  const split = emptySplit(session?.style ?? { claimHidden: false });
  for (const id of sample?.ids ?? []) {
    addToSplit(split, decisionOf(id));
  }
  const flyToSample = () => {
    if (sample === null) return;
    const area = outlineArea([
      sample.box.left,
      sample.box.top,
      sample.box.right,
      sample.box.top,
      sample.box.right,
      sample.box.bottom,
    ]);
    if (area !== null) void engine.flyToArea(area);
  };
  return (
    <div
      ref={frame}
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
      data-testid="slide-marks"
      data-collapsed={collapsed}
      data-ids={ids}
    >
      {ids ? (
        <RegionTags
          regions={regions}
          confidence={confidence}
          current={current}
          register={register}
        />
      ) : null}
      {ring && ring.length > 0 && current !== null ? (
        <CurrentMark engine={engine} object={current} ring={ring} commenting={commenting} />
      ) : null}
      {sample !== null && collapsed ? (
        <CellCluster
          ref={(node) => {
            chip.current = node;
            if (node !== null) place();
          }}
          split={split}
          data-testid="sample-chip"
          onClick={flyToSample}
          className="pointer-events-auto absolute top-0 left-0"
        />
      ) : null}
      {wholeShown && onWholeSlide !== null ? (
        <div className="pointer-events-auto absolute bottom-4 left-4 flex gap-2">
          <WholeSlideButton testId="whole-slide-button" onClick={onWholeSlide} />
        </div>
      ) : null}
    </div>
  );
}
