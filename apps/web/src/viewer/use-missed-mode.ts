import type { ReviewObject } from "@parfocal/api-client";
import { useEffect, useState } from "react";
import { stageToolOf } from "./stage-tools.ts";

export type MissedDrawing = {
  readonly tool: string;
  readonly arm: (tool: string) => void;
  readonly release: () => void;
};

export const missedRailTool = (kind: ReviewObject["kind"]): string =>
  kind === "cell" ? "marker" : "poly";

type Armed = { readonly tool: string; readonly added: number };

export function useMissedMode(drawing: MissedDrawing | undefined, addedCount: number) {
  const [armed, setArmed] = useState<Armed | null>(null);
  const tool = drawing?.tool;
  const on = armed !== null && tool === armed.tool;
  const release = drawing?.release;
  useEffect(() => {
    if (armed === null) return;
    if (tool !== armed.tool) setArmed(null);
    else if (addedCount > armed.added) {
      setArmed(null);
      release?.();
    }
  }, [armed, tool, addedCount, release]);
  const toggle = (kind: ReviewObject["kind"]) => {
    if (drawing === undefined) return;
    if (on) {
      setArmed(null);
      drawing.release();
      return;
    }
    const railTool = missedRailTool(kind);
    setArmed({ tool: stageToolOf(railTool), added: addedCount });
    drawing.arm(railTool);
  };
  return { on, toggle };
}
