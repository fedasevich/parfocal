import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { Keycap } from "@parfocal/ui/components/keycap";
import { cn } from "@parfocal/ui/lib/utils";
import { useRef, useSyncExternalStore } from "react";
import { placeBar } from "../../screens/review/cell-jump.ts";
import { cellMargin } from "../../screens/review/type-bar.tsx";
import { cellBarButton, cellBarFrame } from "../../screens/review/type-bar-look.ts";
import { outlineCentre, slideToScreen } from "../stage-geometry.ts";
import { useStageBlocks } from "../stage-minimap.tsx";
import { useStateNames } from "../stain/state-names.ts";
import {
  cellStates,
  type PagedCells,
  type StainMarkName,
  type ViewerEngine,
} from "../viewer-engine.ts";
import { CellRing } from "./cell-ring.tsx";
import { positiveStates } from "./count-model.ts";
import { keyOfMark, markNames } from "./count-tools.ts";
import { useCellOutline } from "./use-cell-outline.ts";
import type { CountSession } from "./use-count-session.ts";
import type { CountToolset } from "./use-count-tools.ts";

const buttonWidth = 124;
const barHeight = 48;
const haloPx = 8;
const answers: readonly StainMarkName[] = ["positive", "negative"];

const barBlocks = [
  '[data-testid="count-line"]',
  '[data-testid="count-cells-grid"]',
  '[data-slot="magnification-bar"]',
  '[data-testid="whole-slide-button"]',
  "[data-minimap-block]",
].join(",");

export function CountStateBar({
  engine,
  tools,
  session,
  paged,
  size,
}: {
  engine: ViewerEngine;
  tools: CountToolset;
  session: CountSession;
  paged: PagedCells | null;
  size: { readonly width: number; readonly height: number };
}) {
  const { t } = useLingui();
  const names = useStateNames();
  const frame = useRef<HTMLDivElement>(null);
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const { asked, only, selected } = tools;
  const { ring } = useCellOutline(asked === null ? only : null, session, paged);
  const blocked = useStageBlocks(frame, barBlocks);
  const many = asked === null && selected.size > 1;
  const spot = outlineCentre(asked?.outline ?? ring);
  const waits = asked === null && (selected.size === 0 || (!many && spot === null));
  const idle = tools.hiding || tools.reshaping !== null || tools.tool === "count-merge";
  const marks = asked === null ? markNames : answers;
  const width = Math.min(size.width - 24, marks.length * buttonWidth + 60);
  const centre = spot === null ? null : slideToScreen(spot, camera, size);
  const box =
    many || centre === null || spot === null
      ? null
      : placeBar(
          centre,
          Math.max(spot.radius * 2 ** camera.zoom, haloPx),
          { width, height: barHeight },
          size,
          cellMargin,
          undefined,
          blocked,
        );
  const state = only === null ? null : (cellStates[tools.stateOf(only) ?? -1] ?? null);
  const isOn = (mark: StainMarkName) => {
    if (asked !== null || only === null) return false;
    if (mark === "positive") return positiveStates.has(tools.stateOf(only) ?? -1);
    return state === mark;
  };
  const count = selected.size;
  return (
    <div
      ref={frame}
      data-testid="count-state-frame"
      className="pointer-events-none absolute inset-0 z-10"
    >
      {waits || idle || size.width === 0 ? null : (
        <div
          role="toolbar"
          aria-label={
            asked !== null
              ? t`Is this cell positive or negative?`
              : t`State of ${count.toLocaleString("en-GB")} selected cells`
          }
          data-count-control=""
          data-testid="count-state-bar"
          data-place={box === null ? "bottom" : "cell"}
          data-theme="dark"
          className={cellBarFrame}
          style={
            box === null
              ? {
                  left: "50%",
                  bottom: 72,
                  width,
                  height: barHeight,
                  transform: "translateX(-50%)",
                }
              : { left: box.left, top: box.top, width: box.width, height: box.height }
          }
        >
          {marks.map((mark) => (
            <Button
              key={mark}
              variant="ghost"
              data-mark={mark}
              aria-pressed={isOn(mark)}
              onClick={() => tools.setState(mark)}
              className={cn(cellBarButton, "text-fg")}
            >
              <CellRing state={mark} className="size-4" />
              {names[mark]}
              <Keycap action={keyOfMark[mark]} size="sm" />
            </Button>
          ))}
          <IconButton
            icon="close"
            variant="ghost"
            label={asked === null ? t`Clear the selection` : t`Drop this cell`}
            title={asked === null ? t`Clear the selection` : t`Drop this cell`}
            onClick={tools.leave}
          />
        </div>
      )}
    </div>
  );
}
