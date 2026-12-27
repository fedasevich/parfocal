import type { ResultSet } from "@parfocal/api-client";
import { type ReactNode, useMemo, useState } from "react";
import type { ClassPaint } from "../class-paint.ts";
import type { PickedCell } from "../result-cell-pick.ts";
import type { chunkCells } from "../stage-geometry.ts";
import {
  cellStates,
  numberOfRow,
  type PagedCells,
  rowOfNumber,
  type StainMarkName,
  type ViewerEngine,
} from "../viewer-engine.ts";
import { flyToCell, pickedCell } from "./go-to-cell.ts";
import { cellsInside, StainLoopLayer } from "./stain-loop-layer.tsx";
import { StainPanel } from "./stain-panel.tsx";
import { stateHex, statePaints } from "./stain-rules.ts";
import { useStateNames } from "./state-names.ts";
import { useStainCount } from "./use-stain-count.ts";

type LiveCells = Parameters<typeof chunkCells>[1];

const undefinedState = cellStates.indexOf("undefined");

const asTheyAre = (cells: LiveCells): LiveCells => cells;

export function useStainedSet({
  set,
  paged,
  classPaints,
  inTask,
  engine,
  picked,
  onPick,
}: {
  set: ResultSet;
  paged: PagedCells | null;
  classPaints: readonly ClassPaint[];
  inTask: boolean;
  engine: ViewerEngine;
  picked: number | null;
  onPick: (cell: PickedCell) => void;
}): {
  readonly paints: readonly ClassPaint[];
  readonly cellsOf: (cells: LiveCells) => LiveCells;
  readonly stainKey: string;
  readonly panel: ReactNode;
} {
  const [open, setOpen] = useState(false);
  const [brush, setBrush] = useState<StainMarkName | null>(null);
  const view = useStainCount(set.id, paged, open && !inTask);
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
  const undefinedCells = useMemo(() => {
    if (states === null || paged === null) return [];
    const found: number[] = [];
    for (let row = 0; row < states.length; row++)
      if (states[row] === undefinedState) found.push(numberOfRow(paged.summary, row));
    return found;
  }, [states, paged]);
  const paintsNow = states === null ? classPaints : stained;
  const goTo = (cell: number) => {
    if (paged === null) return;
    pickedCell(set.id, paged, paintsNow, cell).then(
      (found) => {
        if (found === null) return;
        onPick(found);
        flyToCell(engine, found);
      },
      (error: unknown) => console.error("the undefined cell did not load", error),
    );
  };
  const markPicked = async (cell: number, mark: StainMarkName | null) => {
    const at = undefinedCells.indexOf(cell);
    const next = undefinedCells[at + 1] ?? undefinedCells[0];
    const answers = at >= 0 && mark !== null && mark !== "undefined";
    const kept = await view.markCells([cell], mark);
    if (kept && answers && next !== undefined && next !== cell) goTo(next);
  };
  const still = view.state?.can_change !== true || view.state.count.locked_at !== null;
  const drawing = states !== null && !still ? brush : null;
  const panel = inTask ? null : (
    <>
      <StainPanel
        setId={set.id}
        name={set.name}
        open={open}
        view={view}
        picked={picked}
        classes={classPaints}
        undefinedCells={undefinedCells}
        brush={drawing}
        onBrush={setBrush}
        onGoTo={goTo}
        onMark={(cell, mark) => void markPicked(cell, mark)}
        onToggle={() => {
          setBrush(null);
          setOpen((now) => !now);
        }}
      />
      {drawing === null || paged === null ? null : (
        <StainLoopLayer
          engine={engine}
          color={stateHex[drawing]}
          onLoop={(loop) => void view.markCells(cellsInside(loop, paged), drawing)}
          onLeave={() => setBrush(null)}
        />
      )}
    </>
  );
  return { paints: paintsNow, cellsOf, stainKey, panel };
}
