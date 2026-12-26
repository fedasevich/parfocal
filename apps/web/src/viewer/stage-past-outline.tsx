import { useMemo, useSyncExternalStore } from "react";
import { useStageRect } from "../annotations/stage-size.ts";
import { type EditShape, ringsOfShape } from "../screens/review/edit-steps.ts";
import { screenScale, slideToScreen, type ViewerEngine } from "./viewer-engine.ts";

const strokes = [
  { stroke: "#111", width: 5, dash: undefined },
  { stroke: "#ffd84d", width: 2.5, dash: "7 5" },
];

export function StagePastOutline({
  engine,
  stage,
  shape,
}: {
  engine: ViewerEngine;
  stage: HTMLElement;
  shape: NonNullable<EditShape>;
}) {
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const rect = useStageRect(stage);
  const { path, left, top } = useMemo(() => {
    const rings = ringsOfShape(shape).flat();
    const [x = 0, y = 0] = rings[0]?.[0] ?? [];
    const steps = rings.map(
      (ring) => `M${ring.map((at) => `${at[0] - x} ${at[1] - y}`).join("L")}Z`,
    );
    return { path: steps.join(""), left: x, top: y };
  }, [shape]);
  const origin = slideToScreen(camera, rect, { x: left, y: top });
  return (
    <svg
      data-testid="past-outline"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
    >
      <g
        fill="none"
        strokeLinejoin="round"
        transform={`translate(${origin.x} ${origin.y}) scale(${screenScale(camera)})`}
      >
        {strokes.map(({ stroke, width, dash }) => (
          <path
            key={stroke}
            d={path}
            stroke={stroke}
            strokeWidth={width}
            strokeDasharray={dash}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
    </svg>
  );
}
