import { cn } from "@parfocal/ui/lib/utils";
import { stateHex } from "../stain/stain-rules.ts";
import type { CellState } from "../viewer-engine.ts";

const dark = "#0b0b0b";

export function CellRing({
  state,
  byHand = false,
  className,
}: {
  state: CellState | null;
  byHand?: boolean;
  className?: string | undefined;
}) {
  const color = state === null ? "currentColor" : stateHex[state];
  const ring = (radius: number) => (
    <>
      {state === null ? null : (
        <circle r={radius + 1.5} stroke={dark} strokeWidth={0.7} strokeOpacity={0.7} />
      )}
      <circle r={radius} stroke={color} strokeWidth={2.4} />
    </>
  );
  return (
    <svg
      viewBox="-10 -10 20 20"
      aria-hidden="true"
      fill="none"
      data-ring={byHand ? "double" : "single"}
      className={cn("size-5 shrink-0", className)}
    >
      {ring(byHand ? 3.6 : 5.4)}
      {byHand ? ring(7.7) : null}
    </svg>
  );
}
