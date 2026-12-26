import type { ReviewObject } from "@parfocal/api-client";
import { useEffect, useMemo } from "react";
import { loadClipper } from "../annotations/brush.ts";
import { type Whole, wholeOf } from "../annotations/whole-shape.ts";
import { ringOfFix } from "./ring-of-fix.ts";
import { ringOfOutline } from "./stage-shape-edit.tsx";

type Fix = Parameters<typeof ringOfFix>[0];

export const wholeOfItem = (
  item: Pick<ReviewObject, "whole"> | undefined,
  fix: Fix,
): Whole | undefined => (ringOfFix(fix) === null ? wholeOf(item?.whole) : wholeOf(fix?.geometry));

export function useCurrentShape(
  item: Pick<ReviewObject, "outline" | "whole"> | undefined,
  fix: Fix,
) {
  const outline = item?.outline;
  const originalRing = useMemo(() => ringOfOutline(outline), [outline]);
  const currentRing = useMemo(() => {
    const fixedRing = ringOfFix(fix);
    return fixedRing === null ? originalRing : ringOfOutline(fixedRing);
  }, [fix, originalRing]);
  const currentWhole = useMemo(() => wholeOfItem(item, fix), [item, fix]);
  const present = currentWhole !== undefined;
  useEffect(() => {
    if (present) loadClipper().catch(() => undefined);
  }, [present]);
  return { originalRing, currentRing, currentWhole };
}
