import { Trans } from "@lingui/react/macro";
import { Icon } from "@parfocal/ui/components/icon";
import { useEffect, useMemo, useRef } from "react";
import type { ViewerEngine } from "./viewer-engine.ts";

export type Ring = readonly (readonly [number, number])[];

const edgePx = 8;
const strokes = [
  { stroke: "#111", width: 9, opacity: 0.55 },
  { stroke: "#fff", width: 6, opacity: 1 },
  { stroke: "#1d5fd1", width: 3, opacity: 1 },
];

export function CurrentMark({
  engine,
  object,
  ring,
  commenting,
}: {
  engine: ViewerEngine;
  object: string;
  ring: Ring;
  commenting: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const shape = useRef<SVGGElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const { box, path } = useMemo(() => {
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    const area = {
      left: Math.min(...xs),
      top: Math.min(...ys),
      right: Math.max(...xs),
      bottom: Math.max(...ys),
    };
    const steps = ring.map(([x, y]) => `${x - area.left} ${y - area.top}`);
    return { box: area, path: ring.length < 3 ? "" : `M${steps.join("L")}Z` };
  }, [ring]);
  useEffect(() => {
    const node = frame.current;
    if (node === null) return;
    let size = { width: node.clientWidth, height: node.clientHeight };
    let label = { width: 0, height: 0 };
    const place = () => {
      const camera = engine.getCamera();
      const scale = 2 ** camera.zoom;
      const x = (value: number) => (value - camera.x) * scale + size.width / 2;
      const y = (value: number) => (value - camera.y) * scale + size.height / 2;
      const [left, top, right, bottom] = [x(box.left), y(box.top), x(box.right), y(box.bottom)];
      shape.current?.setAttribute("transform", `translate(${left} ${top}) scale(${scale})`);
      if (pill.current === null) return;
      const seen = right > 0 && bottom > 0 && left < size.width && top < size.height;
      const across = Math.min(
        Math.max((left + right - label.width) / 2, edgePx),
        size.width - label.width - edgePx,
      );
      const down = Math.max(top - label.height - 3, edgePx);
      pill.current.style.visibility = seen ? "visible" : "hidden";
      pill.current.style.transform = `translate(${Math.round(across)}px, ${Math.round(down)}px)`;
    };
    const measure = () => {
      size = { width: node.clientWidth, height: node.clientHeight };
      label = { width: pill.current?.offsetWidth ?? 0, height: pill.current?.offsetHeight ?? 0 };
      place();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (commenting && pill.current !== null) observer.observe(pill.current);
    const stop = engine.subscribeCamera(place);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [engine, box, commenting]);
  return (
    <div ref={frame} className="absolute inset-0" data-testid="current-mark" data-of={object}>
      <svg aria-hidden="true" className="absolute inset-0 size-full">
        <g ref={shape} fill="none" strokeLinejoin="round">
          {strokes.map(({ stroke, width, opacity }) => (
            <path
              key={stroke}
              d={path}
              stroke={stroke}
              strokeWidth={width}
              strokeOpacity={opacity}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      </svg>
      {commenting ? (
        <span
          ref={pill}
          data-testid="commenting-on"
          className="absolute top-0 left-0 z-1 inline-flex h-7 items-center gap-1.5 rounded-full border-2 border-white bg-accent-fill px-2.5 text-body-sm font-semibold whitespace-nowrap text-on-accent shadow-pop"
        >
          <Icon name="comment" size="xs" />
          <Trans>Commenting on {object}</Trans>
        </span>
      ) : null}
    </div>
  );
}
