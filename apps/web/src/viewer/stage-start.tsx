import { useEffect, useRef } from "react";
import { parkView, takeParkedView } from "../session/parked-view.ts";
import { type StageStart, startCamera } from "./stage-geometry.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export type { StageStart };

export function StageStartCamera({
  engine,
  slideId,
  start,
}: {
  engine: ViewerEngine;
  slideId: string;
  start: StageStart | undefined;
}) {
  const applied = useRef(false);
  const wanted = useRef(start);
  wanted.current = start;
  useEffect(() => {
    const apply = () => {
      const slide = engine.getSlide();
      if (applied.current || slide === null) return;
      applied.current = true;
      const parked = takeParkedView(slideId);
      if (parked !== null) {
        engine.setCamera(parked);
        return;
      }
      if (wanted.current === undefined) return;
      engine.fitToSlide();
      engine.setCamera(startCamera(wanted.current, slide, engine.getCamera().zoom));
    };
    apply();
    const unsubscribe = engine.subscribeCamera(apply);
    return () => {
      unsubscribe();
      if (applied.current) parkView(slideId, engine.getCamera());
    };
  }, [engine, slideId]);
  return null;
}
