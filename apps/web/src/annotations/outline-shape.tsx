import { cn } from "@parfocal/ui/lib/utils";
import { thumbBoxPx } from "./outline-thumb.ts";

export function OutlineShape({
  path,
  colour = "currentColor",
  className,
  testId = "outline-shape",
}: {
  path: string;
  colour?: string;
  className?: string;
  testId?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      data-testid={testId}
      viewBox={`0 0 ${thumbBoxPx} ${thumbBoxPx}`}
      className={cn("size-5 shrink-0", className)}
    >
      <path
        d={path}
        fillRule="evenodd"
        fill={colour}
        fillOpacity={0.28}
        stroke={colour}
        strokeWidth={1.25}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
