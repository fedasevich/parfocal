import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fingerPans, isPenErase } from "../devices/pen-touch.ts";
import { useEscRegistry } from "../keys/esc-owner.tsx";
import type { ViewerEngine } from "../viewer/viewer-engine.ts";
import { screenScale, slideToScreen } from "../viewer/viewer-engine.ts";
import {
  type BrushMode,
  brushDefaultSize,
  brushModeOf,
  loadClipper,
  mapOf,
  paintStroke,
  stepBrushSize,
} from "./brush.ts";
import { type AnnotationDocument, isShapeHidden } from "./document.ts";
import { strokeSamples } from "./freehand.ts";
import type { Point } from "./polygon-draft.ts";
import { at, ringCount, ringOf } from "./shapes.ts";
import { cutWidthPx } from "./split-merge.ts";
import {
  bindSpacePan,
  buttonReleased,
  capturePointer,
  claimStage,
  interruptMotion,
  keepCapture,
  releasePointer,
  slideAt,
} from "./stage-pointer.ts";
import { useStageRect } from "./stage-size.ts";

type BrushLayerProps = {
  engine: ViewerEngine;
  stage: HTMLElement;
  active: boolean;
  document: AnnotationDocument;
  classKey: string | null;
  colour: string;
  cut?: boolean;
  onApply: (next: AnnotationDocument, label: string) => void;
};

type Drawing = { id: number; mode: BrushMode; points: Point[] };

export function BrushLayer({
  engine,
  stage,
  active,
  document,
  classKey,
  colour,
  cut = false,
  onApply,
}: BrushLayerProps) {
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const rect = useStageRect(stage);
  const [stroke, setStroke] = useState<{ mode: BrushMode; points: readonly Point[] } | null>(null);
  const [chosenSize, setSize] = useState(brushDefaultSize);
  const size = cut ? cutWidthPx : chosenSize;
  const escRegistry = useEscRegistry();
  const latest = useRef({ engine, document, classKey, onApply, size, cut });
  latest.current = { engine, document, classKey, onApply, size, cut };

  useEffect(() => {
    if (!active) {
      setStroke(null);
      return;
    }
    void loadClipper();
    const unclaim = claimStage(stage);
    let drawing: Drawing | null = null;
    const pan = bindSpacePan(stage, {
      engine: () => latest.current.engine,
      gesturing: () => drawing !== null,
    });
    const toSlide = (event: PointerEvent): Point => slideAt(latest.current.engine, stage, event);
    const down = (event: PointerEvent) => {
      if (
        fingerPans(event) ||
        (event.button !== 0 && !isPenErase(event)) ||
        drawing !== null ||
        pan.held() ||
        (cut && !(event.target instanceof Node && stage.contains(event.target)))
      )
        return;
      event.stopImmediatePropagation();
      event.preventDefault();
      interruptMotion(latest.current.engine);
      capturePointer(stage, event.pointerId);
      const mode = latest.current.cut ? "erase" : brushModeOf(event);
      drawing = { id: event.pointerId, mode, points: [toSlide(event)] };
      setStroke({ mode: drawing.mode, points: [...drawing.points] });
    };
    const move = (event: PointerEvent) => {
      if (drawing === null || event.pointerId !== drawing.id) {
        pan.track(event);
        return;
      }
      event.stopImmediatePropagation();
      if (buttonReleased(event)) {
        up(event);
        return;
      }
      if (pan.steer(event)) return;
      for (const sample of strokeSamples(event)) drawing.points.push(toSlide(sample));
      setStroke({ mode: drawing.mode, points: [...drawing.points] });
    };
    const up = (event: PointerEvent) => {
      if (drawing === null || event.pointerId !== drawing.id) return;
      event.stopImmediatePropagation();
      const done = drawing;
      drawing = null;
      pan.release();
      releasePointer(stage, event.pointerId);
      setStroke(null);
      const diameter = latest.current.size / screenScale(latest.current.engine.getCamera());
      void loadClipper().then(() => {
        const { document: doc, classKey: key, onApply: apply } = latest.current;
        const next = paintStroke(doc, {
          points: done.points,
          diameter,
          mode: done.mode,
          classKey: key,
        });
        apply(next, done.mode === "erase" ? "Erase map" : "Paint map");
      });
    };
    const cancel = (event: PointerEvent) => {
      if (drawing === null || event.pointerId !== drawing.id) return;
      drawing = null;
      pan.release();
      setStroke(null);
    };
    const lost = keepCapture(stage, (id) => drawing?.id === id, cancel);
    const abandon = () => {
      drawing = null;
      pan.release();
      setStroke(null);
    };
    const resize = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey) return;
      if (event.key === "[") setSize((value) => stepBrushSize(value, -1));
      if (event.key === "]") setSize((value) => stepBrushSize(value, 1));
    };
    const pressed = cut ? stage.ownerDocument : stage;
    pressed.addEventListener("pointerdown", down as EventListener, true);
    stage.addEventListener("pointermove", move, true);
    stage.addEventListener("pointerup", up, true);
    stage.addEventListener("pointercancel", cancel, true);
    stage.addEventListener("lostpointercapture", lost, true);
    window.addEventListener("keydown", resize);
    const leaveRung = escRegistry?.add("drag", { open: () => drawing !== null, peel: abandon });
    return () => {
      pressed.removeEventListener("pointerdown", down as EventListener, true);
      stage.removeEventListener("pointermove", move, true);
      stage.removeEventListener("pointerup", up, true);
      stage.removeEventListener("pointercancel", cancel, true);
      stage.removeEventListener("lostpointercapture", lost, true);
      window.removeEventListener("keydown", resize);
      pan.dispose();
      leaveRung?.();
      unclaim();
    };
  }, [active, cut, stage, escRegistry]);

  const map = mapOf(document, classKey);
  const mapPath =
    map === null || isShapeHidden(document, map)
      ? ""
      : Array.from({ length: ringCount(map) }, (_, ring) => {
          const points = ringOf(map, ring);
          let path = "";
          for (let i = 0; i + 1 < points.length; i += 2) {
            const p = slideToScreen(camera, rect, { x: at(points, i), y: at(points, i + 1) });
            path += `${i === 0 ? "M" : "L"}${p.x} ${p.y}`;
          }
          return `${path}Z`;
        }).join("");
  const strokePath =
    stroke === null
      ? ""
      : stroke.points
          .map((point, index) => {
            const p = slideToScreen(camera, rect, point);
            return `${index === 0 ? "M" : "L"}${p.x} ${p.y}`;
          })
          .join(" ");

  return (
    <svg
      data-testid="brush-layer"
      data-cut={cut ? "true" : undefined}
      data-size={size}
      data-drawing={stroke === null ? 0 : stroke.points.length}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
    >
      {mapPath === "" ? null : (
        <path
          data-testid="brush-map"
          d={mapPath}
          fillRule="evenodd"
          fill={colour}
          fillOpacity={0.4}
        />
      )}
      {stroke === null ? null : (
        <path
          d={`${strokePath}${stroke.points.length === 1 ? "l0 0" : ""}`}
          fill="none"
          stroke={stroke.mode === "erase" ? "#fff" : colour}
          strokeOpacity={0.5}
          strokeWidth={size}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
