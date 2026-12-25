import { type RefObject, useEffect, useRef } from "react";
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

export function StageStartCamera({
  engine,
  slideId,
  start,
  object,
}: {
  engine: ViewerEngine;
  slideId: string;
  start: StageStart | undefined;
  object: string | undefined;
}) {
  const applied = useRef(false);
  const wanted = useRef({ start, object });
  wanted.current = { start, object };
  useEffect(() => {
    const opening = placeInAddress(window.location, slideId) ?? wanted.current.start;
    if (applied.current || opening === undefined) return;
    holdOpeningPlace(engine, wanted.current.object);
    const apply = () => {
      const slide = engine.getSlide();
      if (applied.current || slide === null) return;
      applied.current = true;
      engine.fitToSlide();
      engine.setCamera(startCamera(opening, slide, engine.getCamera().zoom));
    };
    apply();
    return engine.subscribeCamera(apply);
  }, [engine, slideId]);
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
    return () => {
      unsubscribe();
      onLeave();
      window.removeEventListener("pagehide", onLeave, true);
    };
  }, [engine, slideId, touched]);
  return null;
}
