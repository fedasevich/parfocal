import { cn } from "@parfocal/ui/lib/utils";
import { thumbBoxPx, thumbPathOfRing } from "../../annotations/outline-thumb.ts";
import { stateHex } from "../stain/stain-rules.ts";
import type { CellState } from "../viewer-engine.ts";
import { CellRing } from "./cell-ring.tsx";

const dark = "#0b0b0b";

export function CellShape({
  ring,
  state,
  byHand,
  className,
}: {
  ring: ArrayLike<number> | null | undefined;
  state: CellState;
  byHand: boolean;
  className?: string;
}) {
  const path = thumbPathOfRing(ring);
  if (path === null) return <CellRing state={state} byHand={byHand} className={className} />;
  const colour = stateHex[state];
  const line = (width: number, stroke: string) => (
    <path d={path} stroke={stroke} strokeWidth={width} vectorEffect="non-scaling-stroke" />
  );
  return (
    <svg
      viewBox={`-3 -3 ${thumbBoxPx + 6} ${thumbBoxPx + 6}`}
      aria-hidden="true"
      fill="none"
      strokeLinejoin="round"
      data-testid="cell-shape"
      data-ring={byHand ? "double" : "single"}
      className={cn("shrink-0", className)}
    >
      <path d={path} fill={colour} fillOpacity={0.18} />
      {byHand ? line(9, dark) : line(4.5, dark)}
      {byHand ? line(7.5, colour) : line(3, colour)}
      {byHand ? line(3, dark) : null}
    </svg>
  );
}
