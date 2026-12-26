import {
  getListResultSetRegionsQueryOptions,
  type ReviewObject,
  useListResultSetRegions,
  useListReviewObjects,
  useListSlideResultSets,
} from "@parfocal/api-client";
import { useQueries } from "@tanstack/react-query";
import { useRef } from "react";
import { withParts } from "../../annotations/shape-parts.ts";
import type { StillObject } from "../../viewer/still-engine.tsx";
import { useStillObjects } from "../../viewer/use-still-objects.ts";
import { okData } from "../placeholder.tsx";

const noDecision = () => undefined;

const isTumorRegion = (item: ReviewObject) =>
  item.kind === "region" && item.class_name.toLowerCase() === "tumor";

export type SlideOutline = {
  readonly objects: readonly StillObject[];
  readonly available: boolean | undefined;
};

export function useSlideOutline(
  taskId: string | undefined,
  slideId: string | undefined,
  wanted: boolean,
): SlideOutline {
  const known = slideId !== undefined;
  const inTask = known && taskId !== undefined;
  const listed = useListReviewObjects(taskId ?? "", slideId ?? "", { query: { enabled: inTask } });
  const sets = useListSlideResultSets(slideId ?? "", { query: { enabled: known } });
  const tumor = (okData(listed.data)?.objects ?? []).filter(isTumorRegion);
  const { objects: taskObjects } = useStillObjects(tumor, noDecision, null);
  const ready = (okData(sets.data) ?? []).filter(
    (set) => set.status === "ready" && set.region_count > 0,
  );
  const ownRegions = wanted && known && tumor.length === 0;
  const fetched = useQueries({
    queries: ready.map((set) => ({
      ...getListResultSetRegionsQueryOptions(set.id),
      enabled: ownRegions,
    })),
  });
  const fromSets = ready.flatMap((set, index) =>
    stillRegionsOf(set.id, okData(fetched[index]?.data)?.regions),
  );
  const kept = useStableObjects(fromSets);
  const pending = known && ((inTask && listed.isPending) || sets.isPending);
  const available = !known || pending ? undefined : tumor.length > 0 || ready.length > 0;
  return { objects: tumor.length > 0 ? taskObjects : kept, available };
}

type SetRegion = {
  readonly number: number;
  readonly outline: ArrayLike<number>;
  readonly whole?: unknown;
  readonly score?: number | null | undefined;
};

function stillRegionsOf(setId: string, regions: readonly SetRegion[] | undefined): StillObject[] {
  return (regions ?? [])
    .filter((region) => region.outline.length >= 6)
    .map((region) => ({
      id: `${setId}:region:${region.number}`,
      ring: region.outline,
      ...withParts(region.whole),
      inSlide: true,
      className: "tumor",
      score: region.score ?? 1,
      decision: null,
    }));
}

function useStableObjects(objects: readonly StillObject[]): readonly StillObject[] {
  const signature = objects.map((item) => `${item.id}:${item.score}`).join("|");
  const kept = useRef<{ signature: string; value: readonly StillObject[] } | null>(null);
  if (kept.current?.signature !== signature) kept.current = { signature, value: objects };
  return kept.current.value;
}

export function useSetRegions(setId: string | undefined): readonly StillObject[] | null {
  const fetched = useListResultSetRegions(setId ?? "", undefined, {
    query: { enabled: setId !== undefined },
  });
  const objects = useStableObjects(
    setId === undefined ? [] : stillRegionsOf(setId, okData(fetched.data)?.regions),
  );
  return setId === undefined ? null : objects;
}
