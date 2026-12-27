import type { ResultSet } from "@parfocal/api-client";
import { type ReactNode, useMemo, useState } from "react";
import type { ClassPaint } from "../class-paint.ts";
import type { chunkCells } from "../stage-geometry.ts";
import { cellStates, type PagedCells, rowOfNumber } from "../viewer-engine.ts";
import { StainPanel, useStateNames } from "./stain-panel.tsx";
import { statePaints } from "./stain-rules.ts";
import { useStainCount } from "./use-stain-count.ts";

type LiveCells = Parameters<typeof chunkCells>[1];

const asTheyAre = (cells: LiveCells): LiveCells => cells;

export function useStainedSet(
  set: ResultSet,
  paged: PagedCells | null,
  classPaints: readonly ClassPaint[],
  where: { readonly inTask: boolean },
): {
  readonly paints: readonly ClassPaint[];
  readonly cellsOf: (cells: LiveCells) => LiveCells;
  readonly stainKey: string;
  readonly panel: (picked: number | null) => ReactNode;
} {
  const [open, setOpen] = useState(false);
  const view = useStainCount(set.id, paged, open && !where.inTask);
  const names = useStateNames();
  const { counted } = view;
  const states = open ? (counted?.states ?? null) : null;
  const namesKey = cellStates.map((state) => names[state]).join("|");
  const stained = useMemo(() => {
    const told = namesKey.split("|");
    return statePaints(cellStates, (state) => told[cellStates.indexOf(state)] ?? state);
  }, [namesKey]);
  const cellsOf = useMemo(() => {
    if (states === null || paged === null) return asTheyAre;
    return (cells: LiveCells): LiveCells => ({
      forEachLive: (visit) =>
        cells.forEachLive((chunk, local) =>
          visit(chunk, local, states[rowOfNumber(paged.summary, chunk.number[local] ?? 0)] ?? 0),
        ),
    });
  }, [states, paged]);
  const stainKey = useMemo(
    () =>
      states === null
        ? ""
        : `${view.rules?.cutoffs.join()}/${view.rules?.undefined}/${[...view.marks].join()}/${view.rules?.dab.join()}/${view.rules?.hematoxylin.join()}`,
    [states, view.rules, view.marks],
  );
  return {
    paints: states === null ? classPaints : stained,
    cellsOf,
    stainKey,
    panel: (picked) =>
      where.inTask ? null : (
        <StainPanel
          name={set.name}
          open={open}
          view={view}
          picked={picked}
          onToggle={() => setOpen((now) => !now)}
        />
      ),
  };
}
