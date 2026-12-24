import { useMemo, useState } from "react";
import { crossingEdges } from "../../annotations/reshape.ts";
import type { StageDraw } from "../../viewer/object-stage.tsx";
import { outlineChanged, outlineRing } from "../../viewer/outline-draft.ts";
import type { OutlineWork } from "../../viewer/stage-outline-tools.tsx";

type Settle = (points: Float32Array) => void;

export type OutlineDrawing = {
  readonly drawingKey: string | null;
  readonly work: OutlineWork | null;
  readonly crossing: boolean;
  readonly start: (key: string, how: "copy" | "scratch") => void;
  readonly stop: () => void;
  readonly onWork: (work: OutlineWork) => void;
  readonly commit: (onSettle: Settle) => void;
  readonly stageDraw: (
    key: string,
    source: readonly number[] | undefined,
    onSettle: Settle,
  ) => StageDraw | null;
};

export function useOutlineDrawing(): OutlineDrawing {
  const [session, setSession] = useState<{
    readonly key: string;
    readonly fromScratch: boolean;
  } | null>(null);
  const [work, setWork] = useState<OutlineWork | null>(null);
  const outline = work?.outline ?? null;
  const crossing = useMemo(
    () => outline !== null && crossingEdges(outlineRing(outline)).length > 0,
    [outline],
  );
  const start = (key: string, how: "copy" | "scratch") => {
    setWork(null);
    setSession({ key, fromScratch: how === "scratch" });
  };
  const stop = () => {
    setWork(null);
    setSession(null);
  };
  const commit = (onSettle: Settle) => {
    if (crossing || (work !== null && work.sketch !== null)) return;
    stop();
    if (outline !== null && outlineChanged(outline)) {
      onSettle(Float32Array.from(outlineRing(outline).flat()));
    }
  };
  return {
    drawingKey: session?.key ?? null,
    work,
    crossing,
    start,
    stop,
    onWork: setWork,
    commit,
    stageDraw: (key, source, onSettle) =>
      session?.key === key
        ? {
            work,
            fromScratch: session.fromScratch,
            source: source ?? null,
            onWork: setWork,
            onCommit: () => commit(onSettle),
            onCancel: stop,
          }
        : null,
  };
}
