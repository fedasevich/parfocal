import type { ReviewObject } from "@parfocal/api-client";
import { useEffect, useEffectEvent } from "react";
import { clickSlopScreenPixels } from "../annotations/click-press.ts";
import { slideAt } from "../annotations/stage-pointer.ts";
import { isObjectHidden } from "./hidden-classes.ts";
import { clickPickReachScreenPixels, objectAtPoint } from "./stage-click-pick.ts";
import type { useReviewFixes } from "./stage-review-fixes.ts";
import type { StageClick } from "./use-unselect.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export const onControl = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest("button, a, input, textarea, select, [role=dialog]") !== null;

const overTheSlide =
  '[role="toolbar"], [data-testid="context-bar"], [data-testid="pin-composer"], [data-testid="pin-thread"]';

export function useObjectClicks({
  enabled,
  stage,
  engine,
  objects,
  fixes: { fates, fixed },
  onClick,
}: {
  enabled: boolean;
  stage: HTMLElement | null;
  engine: ViewerEngine;
  objects: readonly ReviewObject[];
  fixes: Pick<ReturnType<typeof useReviewFixes>, "fates" | "fixed">;
  onClick: (clicked: StageClick) => void;
}) {
  const clickAt = useEffectEvent(onClick);
  useEffect(() => {
    const area = stage?.closest<HTMLElement>('[data-testid="slide-stage"]') ?? null;
    if (!enabled || stage === null || area === null) return;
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
      if (event.target.closest(overTheSlide)) return;
      const hit = objectAtPoint(
        objects,
        slideAt(engine, stage, event),
        clickPickReachScreenPixels / 2 ** engine.getCamera().zoom,
        (id) => isObjectHidden(engine, id) || fates.has(id) || fixed.get(id)?.deleted === true,
      );
      clickAt({ hit, onTissue: stage.contains(event.target), at: event.timeStamp });
    };
    area.addEventListener("pointerdown", onDown, true);
    area.addEventListener("pointerup", onUp, true);
    return () => {
      area.removeEventListener("pointerdown", onDown, true);
      area.removeEventListener("pointerup", onUp, true);
    };
  }, [enabled, stage, engine, objects, fates, fixed]);
}
