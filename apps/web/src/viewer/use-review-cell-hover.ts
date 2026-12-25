import type { ReviewObject } from "@parfocal/api-client";
import { useMemo } from "react";
import { type ReviewConfidence, reviewConfidence } from "../screens/review/ai-wording.ts";
import { showsClaim } from "../screens/review/decision-style.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { useDisplayDefaults } from "../shell/display-defaults.ts";
import { useResolvedSettings } from "../shell/resolved-settings.ts";
import { hoverCellOf, placedCellAt, placedCells } from "./cell-hover-data.ts";
import { type CellFinder, type HoverHit, useCellFinder } from "./cell-hover-store.ts";
import { useHiddenObjects } from "./hidden-classes.ts";
import { clickPickReachScreenPixels } from "./stage-click-pick.ts";
import type { ReviewFate, ReviewFix } from "./stage-review-fixes.ts";
import { useReviewConfidence } from "./use-score-hidden.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export function useReviewCellHover(
  session: ReviewSession,
  fixed: ReadonlyMap<string, ReviewFix>,
  fates: ReadonlyMap<string, ReviewFate>,
  enabled: boolean,
  engine: ViewerEngine,
) {
  const hiddenObjects = useHiddenObjects(engine);
  const { classPalette: palette } = useDisplayDefaults();
  const confidence = useReviewConfidence();
  const { objects, decisions, classes } = session;
  const hidden = !showsClaim(session.style);
  const placed = useMemo(
    () =>
      placedCells(objects, fixed, fates).filter((item) => !hiddenObjects.has(item.object.object)),
    [objects, fixed, fates, hiddenObjects],
  );
  const byId = useMemo(() => new Map(objects.map((item) => [item.object, item])), [objects]);
  const rings = useMemo(
    () => new Map(placed.map((item) => [item.object.object, item.ring])),
    [placed],
  );
  const finder = useMemo((): CellFinder | null => {
    if (!enabled) return null;
    const hitOf = (object: ReviewObject): HoverHit => ({
      key: object.object,
      ring: rings.get(object.object) ?? [],
      cell: hoverCellOf(object, {
        hidden,
        confidence,
        classes,
        palette,
        decision: decisions.get(object.object),
        fix: fixed.get(object.object),
      }),
    });
    return {
      first: true,
      at: (point, perPixel) => {
        const found = placedCellAt(placed, point, clickPickReachScreenPixels * perPixel);
        return found === null ? null : hitOf(found.object);
      },
      byKey: (key) => {
        const found = byId.get(key);
        return found?.kind === "cell" ? hitOf(found) : null;
      },
    };
  }, [enabled, placed, rings, byId, hidden, confidence, classes, palette, decisions, fixed]);
  useCellFinder(finder);
}
