import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Point } from "../../annotations/polygon-draft.ts";
import { insideShape } from "../../annotations/shape-parts.ts";
import {
  bindSpacePan,
  capturePointer,
  dropFocus,
  interruptMotion,
  releasePointer,
  slideAt,
} from "../../annotations/stage-pointer.ts";
import { useStageRect } from "../../annotations/stage-size.ts";
import { fingerPans } from "../../devices/pen-touch.ts";
import { useEscRegistry } from "../../keys/esc-owner.tsx";
import { onControl } from "../use-object-clicks.ts";
import {
  numberOfRow,
  type PagedCells,
  slideToScreen,
  type ViewerEngine,
} from "../viewer-engine.ts";

const smallestStep = 3;

export function cellsInside(loop: readonly Point[], paged: PagedCells): number[] {
  if (loop.length < 3) return [];
  const xs = loop.map((point) => point.x);
  const ys = loop.map((point) => point.y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const ring = loop.flatMap((point) => [point.x, point.y]);
  const { summary, edits } = paged;
  const found: number[] = [];
  for (let row = 0; row < summary.count; row++) {
    const x = summary.x[row] ?? 0;
    const y = summary.y[row] ?? 0;
    if (x < left || x > right || y < top || y > bottom) continue;
    const cell = numberOfRow(summary, row);
    if (!edits.isRemoved(cell) && insideShape({ ring }, x, y)) found.push(cell);
  }
  return found;
}

function Loop({
  engine,
  stage,
  color,
  onLoop,
  onLeave,
}: {
  engine: ViewerEngine;
  stage: HTMLElement;
  color: string;
  onLoop: (loop: readonly Point[]) => void;
  onLeave: () => void;
}) {
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const rect = useStageRect(stage);
  const escRegistry = useEscRegistry();
  const [loop, setLoop] = useState<readonly Point[]>([]);
  const latest = useRef({ engine, onLoop, onLeave });
  latest.current = { engine, onLoop, onLeave };
  useEffect(() => {
    let drawing: { id: number; points: Point[]; x: number; y: number } | null = null;
    const pan = bindSpacePan(stage, {
      engine: () => latest.current.engine,
      gesturing: () => drawing !== null,
    });
    const drop = () => {
      drawing = null;
      setLoop([]);
      pan.release();
    };
    const down = (event: PointerEvent) => {
      if (fingerPans(event) || event.button !== 0 || pan.held() || onControl(event.target)) return;
      event.stopPropagation();
      event.preventDefault();
      dropFocus(stage.ownerDocument);
      interruptMotion(latest.current.engine);
      capturePointer(stage, event.pointerId);
      const at = slideAt(latest.current.engine, stage, event);
      drawing = { id: event.pointerId, points: [at], x: event.clientX, y: event.clientY };
    };
    const move = (event: PointerEvent) => {
      if (drawing === null) {
        pan.track(event);
        return;
      }
      event.stopPropagation();
      if (Math.hypot(event.clientX - drawing.x, event.clientY - drawing.y) < smallestStep) return;
      drawing.x = event.clientX;
      drawing.y = event.clientY;
      drawing.points.push(slideAt(latest.current.engine, stage, event));
      setLoop([...drawing.points]);
    };
    const up = (event: PointerEvent) => {
      if (drawing === null || event.pointerId !== drawing.id) return;
      event.stopPropagation();
      const { points } = drawing;
      releasePointer(stage, event.pointerId);
      drop();
      if (points.length > 2) latest.current.onLoop(points);
    };
    const cancel = (event: PointerEvent) => {
      if (drawing === null || event.pointerId !== drawing.id) return;
      releasePointer(stage, event.pointerId);
      drop();
    };
    stage.addEventListener("pointerdown", down, true);
    stage.addEventListener("pointermove", move, true);
    stage.addEventListener("pointerup", up, true);
    stage.addEventListener("pointercancel", cancel, true);
    const leaveRung = escRegistry?.add("draft", {
      open: () => true,
      peel: () => latest.current.onLeave(),
    });
    return () => {
      stage.removeEventListener("pointerdown", down, true);
      stage.removeEventListener("pointermove", move, true);
      stage.removeEventListener("pointerup", up, true);
      stage.removeEventListener("pointercancel", cancel, true);
      pan.dispose();
      leaveRung?.();
    };
  }, [stage, escRegistry]);
  if (loop.length < 2) return null;
  const path = loop
    .map((point) => slideToScreen(camera, rect, point))
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`)
    .join(" ");
  return (
    <>
      <path d={`${path} Z`} fill={color} fillOpacity={0.12} stroke="#111" strokeWidth={4} />
      <path d={`${path} Z`} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    </>
  );
}

export function StainLoopLayer(props: Omit<Parameters<typeof Loop>[0], "stage">) {
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const stage = svg?.closest<HTMLElement>('[data-testid="slide-stage"]') ?? null;
  return (
    <svg
      ref={setSvg}
      data-testid="stain-loop"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible"
    >
      {stage === null ? null : <Loop {...props} stage={stage} />}
    </svg>
  );
}
