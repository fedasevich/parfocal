import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { useEffect, useMemo, useRef } from "react";
import { cueStyle, edgeCues, neighbourTargets } from "../screens/viewer-tools/edge-cues.ts";
import type { SlideAreaEntry } from "./slide-areas.ts";
import { viewportRect } from "./stage-geometry.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

const pill = { width: 190, height: 32 };
const edgeMargin = 72;

const arrows = { left: "←", right: "→", top: "↑", bottom: "↓" } as const;

function distanceText(mm: number) {
  return mm >= 10 ? `${Math.round(mm)} mm` : `${mm.toFixed(1)} mm`;
}

export function StageEdgeCues({
  engine,
  areas,
  order,
  current,
  onGoTo,
}: {
  engine: ViewerEngine;
  areas: readonly SlideAreaEntry[];
  order: readonly string[];
  current: string | null;
  onGoTo: (object: string) => void;
}) {
  const { t } = useLingui();
  const frame = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const targets = useMemo(() => {
    if (current === null) return [];
    const centres = new Map(
      areas.map(({ object, bounds }): [string, [number, number]] => [
        object,
        [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2],
      ]),
    );
    return neighbourTargets([...order], current, (object) => centres.get(object));
  }, [areas, order, current]);
  useEffect(() => {
    const node = frame.current;
    if (node === null || targets.length === 0) return;
    let size = { width: node.clientWidth, height: node.clientHeight };
    const place = () => {
      const camera = engine.getCamera();
      const spacing = engine.getSlide()?.micronsPerPixel ?? null;
      const cues = edgeCues(size, viewportRect(camera, size), targets, {
        pill,
        margin: edgeMargin,
      });
      for (const target of targets) {
        const button = buttons.current.get(target.direction);
        if (button === undefined) continue;
        const cue = cues.find((item) => item.direction === target.direction);
        button.hidden = cue === undefined;
        if (cue === undefined) continue;
        const { left, right, top, bottom, transform } = {
          left: undefined,
          right: undefined,
          top: undefined,
          bottom: undefined,
          ...cueStyle(cue, edgeMargin),
        };
        Object.assign(button.style, {
          left: left === undefined ? "auto" : `${Math.round(left)}px`,
          right: right === undefined ? "auto" : `${Math.round(right)}px`,
          top: top === undefined ? "auto" : `${Math.round(top)}px`,
          bottom: bottom === undefined ? "auto" : `${Math.round(bottom)}px`,
          transform,
        });
        button.dataset.side = cue.side;
        const [arrow, distance] = button.querySelectorAll<HTMLElement>("[data-cue-part]");
        const away =
          spacing === null
            ? ""
            : distanceText(
                (Math.hypot(target.centre[0] - camera.x, target.centre[1] - camera.y) * spacing) /
                  1000,
              );
        if (arrow && arrow.textContent !== arrows[cue.side]) arrow.textContent = arrows[cue.side];
        if (distance && distance.textContent !== away) distance.textContent = away;
      }
    };
    const observer = new ResizeObserver(() => {
      size = { width: node.clientWidth, height: node.clientHeight };
      place();
    });
    observer.observe(node);
    place();
    const stop = engine.subscribeCamera(place);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [engine, targets]);
  if (targets.length === 0) return null;
  return (
    <div
      ref={frame}
      data-testid="edge-cues"
      className="pointer-events-none absolute inset-0 z-2 overflow-hidden"
    >
      {targets.map((target) => (
        <Button
          key={target.direction}
          ref={(node: HTMLButtonElement | null) => {
            if (node === null) buttons.current.delete(target.direction);
            else buttons.current.set(target.direction, node);
          }}
          hidden
          size="text"
          title={target.direction === "back" ? t`Previous area, by size` : t`Next area, by size`}
          data-cue={target.direction}
          data-object={target.object}
          className="pointer-events-auto absolute h-8 gap-2 whitespace-nowrap px-3 text-caption shadow-pop [&[hidden]]:hidden"
          onClick={() => onGoTo(target.object)}
        >
          <span aria-hidden="true" data-cue-part="" />
          <span>
            {target.direction === "back"
              ? t`Previous: ${target.object}`
              : t`Next: ${target.object}`}
          </span>
          <span data-cue-part="" className="font-mono text-fg-dim" />
        </Button>
      ))}
    </div>
  );
}
