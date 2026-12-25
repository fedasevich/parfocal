import { type RefObject, useEffect, useRef } from "react";
import { isRecordedWindow } from "../study/recorded-window.ts";
import {
  addressAt,
  holdOpeningPlace,
  type KeptPlace,
  placeInAddress,
  placeOf,
  replaceAddress,
} from "./kept-place.ts";
import { type StageStart, startCamera } from "./stage-geometry.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export type { StageStart };

export const placeRestMs = 400;

const personInputs = ["pointerdown", "wheel", "keydown"] as const;

type Remembered = () => {
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly z?: number | undefined;
};

function rememberedStart(remembered: Remembered): StageStart | undefined {
  const { x, y, z } = remembered();
  return x === undefined || y === undefined || z === undefined ? undefined : { x, y, scale: z };
}

function whenSlideOpens(engine: ViewerEngine, act: () => void): () => void {
  let done = false;
  const attempt = () => {
    if (done || engine.getSlide() === null) return;
    done = true;
    act();
  };
  attempt();
  return engine.subscribeCamera(attempt);
}

function openAt(engine: ViewerEngine, start: StageStart) {
  const slide = engine.getSlide();
  if (slide === null) return;
  engine.fitToSlide();
  engine.setCamera(startCamera(start, slide, engine.getCamera().zoom));
}

export function StageStartCamera({
  engine,
  slideId,
  start,
  object,
  touched,
  remembered,
}: {
  engine: ViewerEngine;
  slideId: string;
  start: StageStart | undefined;
  object: string | undefined;
  touched: RefObject<string | null>;
  remembered: Remembered | undefined;
}) {
  const opened = useRef(false);
  const wanted = useRef({ start, object, remembered });
  wanted.current = { start, object, remembered };
  useEffect(() => {
    const opening = placeInAddress(window.location, slideId) ?? wanted.current.start;
    if (opened.current || opening === undefined) return;
    holdOpeningPlace(engine, wanted.current.object);
    return whenSlideOpens(engine, () => {
      opened.current = true;
      openAt(engine, opening);
    });
  }, [engine, slideId]);
  const recalls = remembered !== undefined && !isRecordedWindow();
  useEffect(() => {
    if (!recalls) return;
    return whenSlideOpens(engine, () => {
      const { object: asked, remembered: recall } = wanted.current;
      if (opened.current || asked !== undefined || recall === undefined) return;
      opened.current = true;
      const kept = rememberedStart(recall);
      if (kept !== undefined && touched.current !== slideId) openAt(engine, kept);
    });
  }, [engine, slideId, recalls, touched]);
  return null;
}

export function usePersonTouched(slideId: string): RefObject<string | null> {
  const touched = useRef<string | null>(null);
  useEffect(() => {
    const onInput = () => {
      touched.current = slideId;
    };
    for (const name of personInputs)
      window.addEventListener(name, onInput, { capture: true, passive: true });
    return () => {
      for (const name of personInputs) window.removeEventListener(name, onInput, true);
    };
  }, [slideId]);
  return touched;
}

export function KeepPlace({
  engine,
  touched,
  slideId,
  object,
  onPlace,
}: {
  engine: ViewerEngine;
  touched: RefObject<string | null>;
  slideId: string;
  object: string | null | undefined;
  onPlace: (place: KeptPlace) => void;
}) {
  const kept = useRef<KeptPlace | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const latest = useRef({ object, onPlace });
  latest.current = { object, onPlace };
  const writeAddress = useRef(() => {
    if (kept.current === null) return;
    const next = addressAt(window.location, slideId, kept.current, latest.current.object);
    if (next !== null) replaceAddress(next);
  });
  useEffect(() => writeAddress.current());
  useEffect(() => {
    let resting: ReturnType<typeof setTimeout> | undefined;
    let slide = engine.getSlide();
    let fitZoom: number | null = null;
    const keep = () => {
      clearTimeout(resting);
      resting = undefined;
      if (slide === null || fitZoom === null) return;
      kept.current = placeOf(engine.getCamera(), slide, fitZoom);
      writeAddress.current();
      latest.current.onPlace(kept.current);
    };
    const onMove = () => {
      if (touched.current !== slideId) return;
      if (resting === undefined) {
        slide = engine.getSlide();
        fitZoom = engine.getFitZoom();
      }
      clearTimeout(resting);
      resting = setTimeout(keep, placeRestMs);
    };
    onMove();
    const unsubscribe = engine.subscribeCamera(onMove);
    const onLeave = () => {
      if (resting !== undefined) keep();
    };
    window.addEventListener("pagehide", onLeave, true);
    const resized = new ResizeObserver(() => {
      onMove();
      fitZoom = engine.getFitZoom();
    });
    if (frame.current !== null) resized.observe(frame.current);
    return () => {
      resized.disconnect();
      unsubscribe();
      onLeave();
      window.removeEventListener("pagehide", onLeave, true);
    };
  }, [engine, slideId, touched]);
  return (
    <div
      ref={frame}
      aria-hidden="true"
      className="pointer-events-none invisible absolute inset-0"
    />
  );
}
