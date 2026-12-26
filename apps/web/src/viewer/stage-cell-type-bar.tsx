import type { ReviewObject } from "@parfocal/api-client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { TypeId, TypeOption } from "../screens/review/type-bar.ts";
import { TypeBar } from "../screens/review/type-bar.tsx";
import { outlineCentre, slideToScreen } from "./stage-geometry.ts";
import { useStageBlocks } from "./stage-minimap.tsx";
import type { ViewerEngine } from "./viewer-engine.ts";

const haloPx = 8;

const barBlocks = [
  '[data-testid="stage-cells-grid"]',
  '[data-slot="magnification-bar"]',
  '[data-testid="whole-slide-button"]',
  "[data-minimap-block]",
].join(",");

export function StageCellTypeBar({
  engine,
  cell,
  chosen,
  onChoose,
  onHide,
}: {
  engine: ViewerEngine;
  cell: ReviewObject;
  chosen: TypeId | undefined;
  onChoose: (option: TypeOption) => void;
  onHide: () => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  useEffect(() => {
    const node = frame.current;
    if (node === null) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const blocked = useStageBlocks(frame, barBlocks);
  const spot = outlineCentre(cell.outline);
  const ready = spot !== null && size.width > 0;
  const centre = spot === null ? null : slideToScreen(spot, camera, size);
  const radius = spot === null ? 0 : Math.max(spot.radius * 2 ** camera.zoom, haloPx);
  return (
    <div
      ref={frame}
      data-testid="cell-type-frame"
      data-cell-box={
        centre === null
          ? undefined
          : [centre.x - radius, centre.y - radius, centre.x + radius, centre.y + radius]
              .map(Math.round)
              .join(",")
      }
      className="pointer-events-none absolute inset-0"
    >
      {ready && centre !== null ? (
        <TypeBar
          object={cell.object}
          centre={centre}
          scale={1}
          radius={radius}
          size={size}
          chosen={chosen}
          onChoose={onChoose}
          blocked={blocked}
          onHide={onHide}
        />
      ) : null}
    </div>
  );
}
