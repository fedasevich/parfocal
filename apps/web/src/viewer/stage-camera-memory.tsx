import { useEffect, useRef } from "react";
import { recallSlideCamera, rememberSlideCamera } from "../screens/review/slide-switch.ts";
import { isRecordedWindow } from "../study/recorded-window.ts";
import { type RememberedView, viewOfCamera, zoomOfView } from "./camera-view.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

const restMs = 300;

export function StageCameraMemory({
  engine,
  stage,
  userId,
  slideId,
  recalls,
}: {
  engine: ViewerEngine;
  stage: HTMLElement | null;
  userId: string | undefined;
  slideId: string;
  recalls: boolean;
}) {
  const opening = useRef(engine.getCamera());
  const wanted = useRef(recalls);
  useEffect(() => {
    if (stage === null || userId === undefined || isRecordedWindow()) return;
    let size = { width: stage.clientWidth, height: stage.clientHeight };
    const slide = engine.getSlide();
    if (slide === null) return;
    const first = opening.current;
    const now = engine.getCamera();
    const untouched = now.x === first.x && now.y === first.y && now.zoom === first.zoom;
    if (wanted.current && untouched) {
      const { x, y, z } = recallSlideCamera(userId, slideId);
      if (x !== undefined && y !== undefined && z !== undefined) {
        engine.setCamera({
          x: x * slide.width,
          y: y * slide.height,
          zoom: zoomOfView(z, slide, size),
        });
      }
    }
    wanted.current = false;
    let pending: RememberedView | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(timer);
      if (pending !== null) rememberSlideCamera(userId, slideId, pending);
      pending = null;
    };
    const moved = () => {
      pending = viewOfCamera(engine.getCamera(), slide, size);
      clearTimeout(timer);
      timer = setTimeout(save, restMs);
    };
    const observer = new ResizeObserver(() => {
      if (stage.clientWidth > 0 && stage.clientHeight > 0) {
        size = { width: stage.clientWidth, height: stage.clientHeight };
      }
    });
    observer.observe(stage);
    const stop = engine.subscribeCamera(moved);
    window.addEventListener("pagehide", save);
    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [engine, stage, userId, slideId]);
  return null;
}
