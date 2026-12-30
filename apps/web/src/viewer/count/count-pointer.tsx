import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clickSlopScreenPixels } from "../../annotations/click-press.ts";
import { finishStroke, strokeSamples } from "../../annotations/freehand.ts";
import type { Point } from "../../annotations/polygon-draft.ts";
import { insertRingPoint, moveRingPoint, ringMidpoints } from "../../annotations/reshape.ts";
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
import { onControl } from "../use-object-clicks.ts";
import { slideToScreen, type ViewerEngine } from "../viewer-engine.ts";
import type { CountToolset } from "./use-count-tools.ts";

const smallestStepPx = 3;
const handlePx = 10;
const mostHandles = 60;
const overTheSlide = '[role="toolbar"], [data-count-control]';

type Drag = {
  readonly id: number;
  readonly start: Point;
  readonly from: { readonly x: number; readonly y: number };
  readonly adds: boolean;
  readonly kind: "press" | "box" | "path" | "corner";
  readonly corner: number;
  points: Point[];
  last: { x: number; y: number };
  moved: boolean;
};

type Draft =
  | { readonly kind: "none" }
  | { readonly kind: "box"; readonly a: Point; readonly b: Point }
  | { readonly kind: "path"; readonly points: readonly Point[] };

const noDraft: Draft = { kind: "none" };

function Surface({
  engine,
  stage,
  tools,
}: {
  engine: ViewerEngine;
  stage: HTMLElement;
  tools: CountToolset;
}) {
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const rect = useStageRect(stage);
  const [draft, setDraft] = useState<Draft>(noDraft);
  const { reshaping, asked } = tools;
  const latest = useRef({ engine, tools });
  latest.current = { engine, tools };

  useEffect(() => {
    let drag: Drag | null = null;
    const pan = bindSpacePan(stage, {
      engine: () => latest.current.engine,
      gesturing: () => drag !== null,
    });
    const drop = () => {
      drag = null;
      setDraft(noDraft);
      pan.release();
    };
    const cornerAt = (event: PointerEvent): number => {
      const handle = event.target instanceof Element ? event.target.closest("[data-corner]") : null;
      return handle === null ? -1 : Number(handle.getAttribute("data-corner"));
    };
    const down = (event: PointerEvent) => {
      if (fingerPans(event) || event.button !== 0 || pan.held() || onControl(event.target)) return;
      if (event.target instanceof Element && event.target.closest(overTheSlide)) return;
      const { engine: view, tools: now } = latest.current;
      if (now.tool === "count-hand" || now.tool === "count-click") return;
      const onHandle =
        event.target instanceof Element &&
        event.target.closest("[data-corner], [data-between]") !== null;
      const draws = now.tool === "count-loop" || now.tool === "count-add";
      const boxes = event.shiftKey && now.tool !== "count-reshape";
      const holds = onHandle || draws || boxes;
      dropFocus(stage.ownerDocument);
      if (holds) {
        event.stopPropagation();
        event.preventDefault();
        interruptMotion(view);
        capturePointer(stage, event.pointerId);
      }
      const start = slideAt(view, stage, event);
      let corner = cornerAt(event);
      const between =
        event.target instanceof Element ? event.target.closest("[data-between]") : null;
      if (between !== null && now.reshaping !== null) {
        const from = Number(between.getAttribute("data-between"));
        now.setReshaping({
          ...now.reshaping,
          ring: insertRingPoint(now.reshaping.ring, from, start),
          changed: true,
        });
        corner = from + 1;
      }
      drag = {
        id: event.pointerId,
        start,
        from: { x: event.clientX, y: event.clientY },
        last: { x: event.clientX, y: event.clientY },
        adds: event.shiftKey || event.metaKey || event.ctrlKey,
        kind: corner >= 0 ? "corner" : draws ? "path" : boxes ? "box" : "press",
        corner,
        points: [start],
        moved: false,
      };
    };
    const move = (event: PointerEvent) => {
      if (drag === null) {
        pan.track(event);
        return;
      }
      if (event.pointerId !== drag.id) return;
      const away = Math.hypot(event.clientX - drag.from.x, event.clientY - drag.from.y);
      if (away > clickSlopScreenPixels) drag.moved = true;
      if (drag.kind === "press") return;
      event.stopPropagation();
      if (pan.steer(event)) return;
      const { engine: view, tools: now } = latest.current;
      if (!drag.moved) return;
      const at = slideAt(view, stage, event);
      if (drag.kind === "corner") {
        if (now.reshaping !== null)
          now.setReshaping({
            ...now.reshaping,
            ring: moveRingPoint(now.reshaping.ring, drag.corner, at),
            changed: true,
          });
        return;
      }
      if (drag.kind === "box") {
        setDraft({ kind: "box", a: drag.start, b: at });
        return;
      }
      for (const sample of strokeSamples(event)) {
        const step = Math.hypot(sample.clientX - drag.last.x, sample.clientY - drag.last.y);
        if (step < smallestStepPx) continue;
        drag.last = { x: sample.clientX, y: sample.clientY };
        drag.points.push(slideAt(view, stage, sample));
      }
      setDraft({ kind: "path", points: [...drag.points] });
    };
    const up = (event: PointerEvent) => {
      if (drag === null || event.pointerId !== drag.id) return;
      const done = drag;
      const { engine: view, tools: now } = latest.current;
      if (done.kind === "press") {
        drop();
        if (!done.moved) now.pickAt(done.start, done.adds);
        return;
      }
      event.stopPropagation();
      const at = slideAt(view, stage, event);
      releasePointer(stage, event.pointerId);
      drop();
      if (done.kind === "corner") return;
      if (done.kind === "box") {
        if (done.moved) now.pickBox(done.start, at, done.adds);
        else now.pickAt(at, done.adds);
        return;
      }
      if (!done.moved) {
        if (now.tool === "count-loop") now.pickAt(at, done.adds);
        return;
      }
      const outline = finishStroke(done.points, 2 ** view.getCamera().zoom);
      if (outline === null) return;
      if (now.tool === "count-add") {
        now.draw(Array.from(outline));
        return;
      }
      const loop = Array.from({ length: outline.length >> 1 }, (_, corner) => ({
        x: outline[corner * 2] ?? 0,
        y: outline[corner * 2 + 1] ?? 0,
      }));
      now.pickLoop(loop, done.adds);
    };
    const cancel = (event: PointerEvent) => {
      if (drag === null || event.pointerId !== drag.id) return;
      releasePointer(stage, event.pointerId);
      drop();
    };
    stage.addEventListener("pointerdown", down, true);
    stage.addEventListener("pointermove", move, true);
    stage.addEventListener("pointerup", up, true);
    stage.addEventListener("pointercancel", cancel, true);
    return () => {
      stage.removeEventListener("pointerdown", down, true);
      stage.removeEventListener("pointermove", move, true);
      stage.removeEventListener("pointerup", up, true);
      stage.removeEventListener("pointercancel", cancel, true);
      pan.dispose();
    };
  }, [stage]);

  const canBox = tools.tool === "count-select" || tools.tool === "count-merge";
  useEffect(() => {
    if (!canBox) return;
    const view = stage.ownerDocument.defaultView ?? window;
    const look = (event: KeyboardEvent) => stage.toggleAttribute("data-boxing", event.shiftKey);
    const stop = () => stage.removeAttribute("data-boxing");
    view.addEventListener("keydown", look);
    view.addEventListener("keyup", look);
    view.addEventListener("blur", stop);
    return () => {
      view.removeEventListener("keydown", look);
      view.removeEventListener("keyup", look);
      view.removeEventListener("blur", stop);
      stop();
    };
  }, [stage, canBox]);

  const screen = (point: Point) => slideToScreen(camera, rect, point);
  const pathOf = (points: readonly Point[]) =>
    points
      .map(screen)
      .map((point, at) => `${at === 0 ? "M" : "L"}${point.x} ${point.y}`)
      .join(" ");
  const line = (path: string, closed: boolean, testId: string) => (
    <g data-testid={testId} fill={closed ? "rgb(255 255 255 / 0.12)" : "none"}>
      <path d={path} stroke="#0b0b0b" strokeWidth={4} strokeLinejoin="round" />
      <path d={path} stroke="#fff" strokeWidth={2} strokeDasharray="6 4" strokeLinejoin="round" />
    </g>
  );
  const corners = reshaping?.ring.map(([x, y]) => ({ x, y })) ?? [];
  const spare = corners.length <= mostHandles;
  return (
    <>
      {draft.kind === "box"
        ? line(
            `${pathOf([
              draft.a,
              { x: draft.b.x, y: draft.a.y },
              draft.b,
              { x: draft.a.x, y: draft.b.y },
            ])} Z`,
            true,
            "count-box",
          )
        : null}
      {draft.kind === "path" ? line(`${pathOf(draft.points)} Z`, true, "count-path") : null}
      {asked === null
        ? null
        : line(
            `${pathOf(
              Array.from({ length: asked.outline.length >> 1 }, (_, at) => ({
                x: asked.outline[at * 2] ?? 0,
                y: asked.outline[at * 2 + 1] ?? 0,
              })),
            )} Z`,
            true,
            "count-asked",
          )}
      {reshaping === null ? null : (
        <g data-testid="count-reshape">
          {line(`${pathOf(corners)} Z`, true, "count-reshape-line")}
          {spare
            ? ringMidpoints(reshaping.ring).map(({ from, at }) => {
                const { x, y } = screen(at);
                return (
                  <circle
                    key={`between-${from}`}
                    data-between={from}
                    cx={x}
                    cy={y}
                    r={3}
                    fill="#fff"
                    fillOpacity={0.55}
                    stroke="#0b0b0b"
                    className="pointer-events-auto cursor-copy"
                  />
                );
              })
            : null}
          {corners.map((corner, at) => {
            const { x, y } = screen(corner);
            return (
              <rect
                key={`corner-${String(at)}`}
                data-corner={at}
                x={x - handlePx / 2}
                y={y - handlePx / 2}
                width={handlePx}
                height={handlePx}
                rx={2}
                fill="#fff"
                stroke="#0b0b0b"
                className="pointer-events-auto cursor-move"
              />
            );
          })}
        </g>
      )}
    </>
  );
}

export function CountPointer(props: { engine: ViewerEngine; tools: CountToolset }) {
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const stage = svg?.closest<HTMLElement>('[data-testid="slide-stage"]') ?? null;
  return (
    <svg
      ref={setSvg}
      aria-hidden="true"
      data-testid="count-pointer"
      className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible"
    >
      {stage === null ? null : <Surface {...props} stage={stage} />}
    </svg>
  );
}
