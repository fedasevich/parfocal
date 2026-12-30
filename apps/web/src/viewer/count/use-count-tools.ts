import { useLingui } from "@lingui/react/macro";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Ring } from "../../annotations/ai-edit.ts";
import { loadClipper } from "../../annotations/brush.ts";
import type { Point } from "../../annotations/polygon-draft.ts";
import { crossingEdges, type PointRing } from "../../annotations/reshape.ts";
import { insideShape } from "../../annotations/shape-parts.ts";
import { mergeRings } from "../../annotations/split-merge.ts";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import { outlineArea, viewportRect } from "../stage-geometry.ts";
import { cutoffStep, isGraded, withCutoff } from "../stain/stain-rules.ts";
import { useStateNames } from "../stain/state-names.ts";
import {
  numberOfRow,
  type PagedCells,
  type StainMarkName,
  type ViewerEngine,
} from "../viewer-engine.ts";
import { type CellIndex, rowAt, rowsInBox, rowsInLoop } from "./cell-index.ts";
import {
  type CellGroup,
  type CellRef,
  type EditState,
  editStateIndex,
  inGroup,
  kindOfEdit,
  mergedState,
  stepUndefined,
} from "./count-model.ts";
import type { Change } from "./count-store.ts";
import {
  type CountTool,
  closeGap,
  countToolOf,
  mostCorners,
  mostMerged,
  widestOutline,
} from "./count-tools.ts";
import type { CountSession } from "./use-count-session.ts";

const pickReachPx = 10;
const viewedMicrons = 160;
const usualMicrons = 0.25;
const nearEnough = 0.6;

const noCells: ReadonlySet<CellRef> = new Set();

export type AskedCell = {
  readonly outline: readonly number[];
  readonly hides: readonly number[];
  readonly drop: readonly string[];
};

export type Reshaping = {
  readonly cell: CellRef;
  readonly ring: PointRing;
  readonly changed: boolean;
};

const flat = (ring: PointRing): number[] => ring.flat();

export function pairsOf(ring: ArrayLike<number>): Ring {
  const pairs: [number, number][] = [];
  for (let at = 0; at + 1 < ring.length; at += 2) pairs.push([ring[at] ?? 0, ring[at + 1] ?? 0]);
  const [first, last] = [pairs[0], pairs.at(-1)];
  if (pairs.length > 3 && first?.[0] === last?.[0] && first?.[1] === last?.[1]) pairs.pop();
  return pairs;
}

function thinned(outline: readonly number[]): readonly number[] {
  const corners = outline.length / 2;
  if (corners <= mostCorners) return outline;
  const step = corners / mostCorners;
  return Array.from({ length: mostCorners }, (_, at) => Math.floor(at * step)).flatMap((at) => [
    outline[at * 2] ?? 0,
    outline[at * 2 + 1] ?? 0,
  ]);
}

export function useCountTools({
  engine,
  paged,
  index,
  session,
  tool: stageTool,
  armTool,
  size,
}: {
  engine: ViewerEngine;
  paged: PagedCells | null;
  index: CellIndex | null;
  session: CountSession;
  tool: string;
  armTool: (tool: string) => void;
  size: { readonly width: number; readonly height: number };
}) {
  const { t } = useLingui();
  const names = useStateNames();
  const tool = countToolOf(stageTool);
  const { store, view, counted, canChange, rules } = session;
  const [selected, setSelected] = useState<ReadonlySet<CellRef>>(noCells);
  const [walking, setWalking] = useState(false);
  const [asked, setAsked] = useState<AskedCell | null>(null);
  const [reshaping, setReshaping] = useState<Reshaping | null>(null);
  const [group, setGroup] = useState<CellGroup>("all");
  const [hiding, setHiding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const flight = useRef(0);
  const stageSize = useRef(size);
  stageSize.current = size;
  const open = counted?.open ?? [];
  useEffect(() => {
    void loadClipper();
  }, []);

  const now = useRef({ selected, walking, asked, reshaping, open, tool, view, counted });
  now.current = { selected, walking, asked, reshaping, open, tool, view, counted };

  const choose = useCallback((cells: ReadonlySet<CellRef>, walks = false) => {
    now.current = { ...now.current, selected: cells, walking: walks };
    setSelected(cells);
    setWalking(walks);
  }, []);

  const clear = useCallback(() => {
    choose(noCells);
    setAsked(null);
    setReshaping(null);
    setNote(null);
  }, [choose]);

  const stateOf = useCallback(
    (cell: CellRef): number | null => {
      const { counted: seen, view: shown } = now.current;
      if (typeof cell === "number") {
        const row = session.rowOf(cell);
        return row < 0 ? null : (seen?.states[row] ?? null);
      }
      const edit = shown?.edits.find((item) => item.key === cell);
      return edit === undefined || shown === null
        ? null
        : editStateIndex(edit, shown.rules.cutoffs);
    },
    [session.rowOf],
  );

  const ringOf = useCallback(
    async (cell: CellRef): Promise<readonly number[] | null> => {
      if (typeof cell === "string")
        return now.current.view?.edits.find((item) => item.key === cell)?.outline ?? null;
      const found = await paged?.cell(cell);
      return found === null || found === undefined ? null : Array.from(found.ring);
    },
    [paged],
  );

  const flyTo = useCallback(
    (cell: CellRef) => {
      const turn = ++flight.current;
      ringOf(cell).then(
        (ring) => {
          const side = viewedMicrons / (engine.getSlide()?.micronsPerPixel ?? usualMicrons);
          const area = outlineArea(ring, side);
          if (turn !== flight.current || area === null) return;
          const [left, top, width, height] = viewportRect(engine.getCamera(), stageSize.current);
          const away = (middle: number, from: number, length: number) =>
            Math.abs(middle - (from + length / 2)) / length;
          const inSight =
            Math.min(width, height) <= side / nearEnough &&
            away(area.x + area.width / 2, left, width) < nearEnough / 2 &&
            away(area.y + area.height / 2, top, height) < nearEnough / 2;
          if (!inSight) void engine.flyToArea(area);
        },
        (error: unknown) => console.error("the cell did not load", error),
      );
    },
    [ringOf, engine],
  );

  const walk = useCallback(
    (by: 1 | -1, cells: readonly number[] = now.current.open) => {
      const { selected: held } = now.current;
      const [from = null] = held.size === 1 ? held : [];
      const next = stepUndefined(cells, from, by) ?? cells[0] ?? null;
      if (next === null) {
        clear();
        setNote(t`No undefined cells are left`);
        return;
      }
      setAsked(null);
      setReshaping(null);
      setNote(null);
      armTool("count-select");
      choose(new Set([next]), true);
      flyTo(next);
    },
    [clear, armTool, choose, flyTo, t],
  );

  const goTo = useCallback(
    (cell: number) => {
      setAsked(null);
      setReshaping(null);
      setNote(null);
      armTool("count-select");
      choose(new Set([cell]), true);
      flyTo(cell);
    },
    [armTool, choose, flyTo],
  );

  const apply = useCallback(
    (change: Change) => {
      if (!canChange) return;
      store?.apply(change);
    },
    [store, canChange],
  );

  const commit = useCallback(
    (cell: AskedCell, state: EditState) => {
      if (store === null) return;
      const key = store.newKey();
      const kind = kindOfEdit(cell.hides);
      apply({
        ...(cell.drop.length === 0 ? {} : { drop: cell.drop }),
        add: [
          {
            key,
            kind,
            outline: thinned(cell.outline),
            hides: cell.hides,
            state,
            darkness: null,
            inside: true,
            by: null,
            at: null,
          },
        ],
      });
      setAsked(null);
      setReshaping(null);
      if (now.current.tool === "count-add" || now.current.tool === "count-click") {
        choose(noCells);
        setNote(t`Added a cell as ${names[state]}`);
      } else choose(new Set([key]));
    },
    [store, apply, choose, names, t],
  );

  const setState = useCallback(
    (mark: StainMarkName) => {
      const held = now.current;
      if (!canChange) return;
      if (held.asked !== null) {
        if (mark === "positive" || mark === "negative") commit(held.asked, mark);
        return;
      }
      if (held.selected.size === 0) {
        setNote(t`Select cells first, then set a state`);
        return;
      }
      const cells: number[] = [];
      const added: string[] = [];
      for (const cell of held.selected)
        if (typeof cell === "number") cells.push(cell);
        else added.push(cell);
      const restates = mark === "positive" || mark === "negative";
      if (added.length > 0 && !restates)
        showUndoToast({ message: t`Added and changed cells can only be positive or negative.` });
      if (cells.length === 0 && !restates) return;
      apply({
        ...(cells.length === 0 ? {} : { marks: cells.map((cell) => ({ cell, mark })) }),
        ...(added.length === 0 || !restates
          ? {}
          : { restate: added.map((key) => ({ key, state: mark })) }),
      });
      const total = cells.length + (restates ? added.length : 0);
      if (held.walking)
        walk(
          1,
          held.open.filter((cell) => !held.selected.has(cell)),
        );
      else
        setNote(
          total === 1
            ? t`Set the cell to ${names[mark]}`
            : t`Set ${total.toLocaleString("en-GB")} cells to ${names[mark]}`,
        );
    },
    [canChange, commit, apply, walk, names, t],
  );

  const letCutoffDecide = useCallback(() => {
    const { selected: held, view: shown } = now.current;
    if (!canChange || held.size === 0 || shown === null) return;
    const cells = [...held].filter((cell) => typeof cell === "number" && shown.marks.has(cell));
    const added = [...held].filter((cell) => typeof cell === "string");
    if (cells.length === 0 && added.length === 0) return;
    apply({
      ...(cells.length === 0
        ? {}
        : { marks: cells.map((cell) => ({ cell: Number(cell), mark: null })) }),
      ...(added.length === 0 ? {} : { drop: added.map(String) }),
    });
    if (added.length > 0) choose(noCells);
    setNote(
      added.length > 0 ? t`Took the change of the outline back` : t`The cutoff decides again`,
    );
  }, [canChange, apply, choose, t]);

  const merge = useCallback(
    async (cells: ReadonlySet<CellRef>) => {
      if (cells.size < 2) return;
      if (cells.size > mostMerged) {
        setNote(t`Merge at most ${mostMerged} cells at once`);
        return;
      }
      const refs = [...cells];
      const rings = await Promise.all(refs.map(ringOf));
      await loadClipper();
      const merged = mergeRings(
        rings.flatMap((ring) => (ring === null ? [] : [pairsOf(ring)])),
        closeGap(engine.getSlide()?.micronsPerPixel),
      );
      if (merged === null || rings.includes(null)) {
        setNote(
          t`These cells are too far apart. Only cells that touch or almost touch can be merged.`,
        );
        return;
      }
      const edits = now.current.view?.edits.filter((edit) => cells.has(edit.key)) ?? [];
      const cell: AskedCell = {
        outline: flat(merged),
        hides: [
          ...refs.filter((ref) => typeof ref === "number"),
          ...edits.flatMap((edit) => edit.hides),
        ],
        drop: edits.map((edit) => edit.key),
      };
      const state = mergedState(refs.map((ref) => stateOf(ref) ?? -1));
      if (state === null) setAsked(cell);
      else commit(cell, state);
    },
    [engine, ringOf, stateOf, commit, t],
  );

  const startReshape = useCallback(
    async (cell: CellRef) => {
      const ring = await ringOf(cell);
      if (ring !== null) setReshaping({ cell, ring: pairsOf(ring), changed: false });
    },
    [ringOf],
  );

  const keepReshaped = useCallback((): boolean => {
    const held = now.current.reshaping;
    if (held === null) return true;
    if (!held.changed) {
      setReshaping(null);
      return true;
    }
    if (crossingEdges(held.ring).length > 0) {
      setNote(t`The outline crosses itself. Move the point back.`);
      return false;
    }
    const edit = now.current.view?.edits.find((item) => item.key === held.cell);
    const cell: AskedCell = {
      outline: flat(held.ring),
      hides: typeof held.cell === "number" ? [held.cell] : (edit?.hides ?? []),
      drop: edit === undefined ? [] : [edit.key],
    };
    const state = mergedState([stateOf(held.cell) ?? -1]);
    if (state !== null) {
      commit(cell, state);
      return true;
    }
    setReshaping(null);
    setAsked(cell);
    return false;
  }, [stateOf, commit, t]);

  const pickTool = useCallback(
    (next: CountTool) => {
      const { selected: held, tool: before } = now.current;
      setNote(null);
      setAsked(null);
      setReshaping(null);
      if (next !== "count-select" && next !== "count-hand" && !canChange) return;
      if (next === "count-merge" && held.size >= 2) {
        void merge(held);
        return;
      }
      if (next === before && next !== "count-select" && next !== "count-hand") {
        armTool("count-select");
        return;
      }
      if (next === "count-add" || next === "count-click") choose(noCells);
      if (next === "count-reshape") {
        const [only] = held;
        if (held.size === 1 && only !== undefined) void startReshape(only);
        else choose(noCells);
      }
      armTool(next);
    },
    [canChange, merge, startReshape, choose, armTool],
  );

  const shown = useCallback(
    (row: number): boolean => {
      const { counted: seen, view: seenView } = now.current;
      if (paged === null || seen === null || seen.hidden[row] === 1) return false;
      const byHand = seenView?.marks.has(numberOfRow(paged.summary, row)) === true;
      return inGroup(group, seen.states[row] ?? 0, byHand);
    },
    [paged, group],
  );

  const editsInside = useCallback(
    (inside: (x: number, y: number) => boolean): string[] => {
      const { view: seen } = now.current;
      if (seen === null) return [];
      return seen.edits
        .filter((edit) => {
          const area = outlineArea(edit.outline);
          if (area === null || !edit.inside) return false;
          if (!inGroup(group, editStateIndex(edit, seen.rules.cutoffs), true)) return false;
          return inside(area.x + area.width / 2, area.y + area.height / 2);
        })
        .map((edit) => edit.key);
    },
    [group],
  );

  const take = useCallback(
    (cells: readonly CellRef[], adds: boolean) => {
      setNote(null);
      choose(new Set(adds ? [...now.current.selected, ...cells] : cells));
    },
    [choose],
  );

  const numbersOf = useCallback(
    (rows: readonly number[]): number[] =>
      paged === null ? [] : rows.filter(shown).map((row) => numberOfRow(paged.summary, row)),
    [paged, shown],
  );

  const pickAt = useCallback(
    (at: Point, adds: boolean) => {
      if (paged === null || index === null) return;
      const { view: seen, tool: active, selected: held } = now.current;
      const reach = pickReachPx / 2 ** engine.getCamera().zoom;
      const [onEdit] = editsAt(seen?.edits ?? [], at);
      const row =
        onEdit === undefined
          ? rowAt(index, at, reach, paged.detail().size * 2, (candidate) => {
              if (!shown(candidate)) return null;
              const chunk = paged.cache.get(paged.summary.chunk[candidate] ?? 0);
              if (chunk === undefined || chunk === null) return null;
              const local = paged.summary.index[candidate] ?? 0;
              return chunk.points.subarray(
                (chunk.offsets[local] ?? 0) * 2,
                (chunk.offsets[local + 1] ?? 0) * 2,
              );
            })
          : null;
      const cell = onEdit ?? (row === null ? null : numberOfRow(paged.summary, row));
      setNote(null);
      if (active === "count-reshape") {
        if (!keepReshaped()) return;
        choose(cell === null ? noCells : new Set([cell]));
        if (cell !== null) void startReshape(cell);
        return;
      }
      const adding = adds || active === "count-merge";
      if (cell === null) {
        if (!adding) choose(noCells);
        return;
      }
      if (!adding) {
        choose(new Set([cell]));
        return;
      }
      const next = new Set(held);
      if (!next.delete(cell)) next.add(cell);
      choose(next);
    },
    [paged, index, engine, shown, choose, keepReshaped, startReshape],
  );

  const offer = useCallback(
    (outline: readonly number[]): boolean => {
      const area = outlineArea(outline);
      if (area === null || now.current.tool !== "count-click") return false;
      if (area.width / 2 > widestOutline) {
        setNote(t`That outline is too large for one cell. Click closer to its middle.`);
        return false;
      }
      const middle = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
      const [onEdit] = editsAt(now.current.view?.edits ?? [], middle);
      const row =
        onEdit !== undefined || paged === null || index === null
          ? null
          : rowAt(index, middle, 0, paged.detail().size * 2, (candidate) => {
              if (now.current.counted?.hidden[candidate] === 1) return null;
              const chunk = paged.cache.get(paged.summary.chunk[candidate] ?? 0);
              if (chunk === undefined || chunk === null) return null;
              const local = paged.summary.index[candidate] ?? 0;
              return chunk.points.subarray(
                (chunk.offsets[local] ?? 0) * 2,
                (chunk.offsets[local + 1] ?? 0) * 2,
              );
            });
      const known =
        onEdit ?? (row === null || paged === null ? null : numberOfRow(paged.summary, row));
      if (known !== null) {
        setAsked(null);
        choose(new Set([known]));
        setNote(t`This cell is already counted`);
        return false;
      }
      setNote(null);
      choose(noCells);
      setAsked({ outline, hides: [], drop: [] });
      return true;
    },
    [paged, index, choose, t],
  );

  const undo = useCallback(() => {
    setAsked(null);
    setReshaping(null);
    const change = store?.undo() ?? null;
    if (change === null) {
      setNote(t`Nothing to undo`);
      return;
    }
    const keys = new Set(store?.read().edits.map((edit) => edit.key));
    choose(
      new Set(
        [...now.current.selected].filter((cell) => typeof cell === "number" || keys.has(cell)),
      ),
    );
    const [cutoff = 0] = change.rules?.cutoffs ?? [];
    setNote(
      change.rules === undefined
        ? t`Took the last change back`
        : t`Cutoff back at ${cutoff.toFixed(2)}`,
    );
  }, [store, choose, t]);

  const { nudge } = session;
  const nudgeCutoff = useCallback(
    (by: 1 | -1) => {
      if (!canChange || rules === null || isGraded(rules)) return;
      nudge((before) => withCutoff(before, (before.cutoffs[0] ?? 0) + by * cutoffStep));
    },
    [canChange, rules, nudge],
  );

  const leave = useCallback((): void => {
    const held = now.current;
    if (held.asked !== null || held.reshaping !== null) {
      setAsked(null);
      setReshaping(null);
    } else if (held.tool !== "count-select") {
      armTool("count-select");
      if (held.tool === "count-merge") choose(noCells);
    } else choose(noCells);
    setNote(null);
  }, [armTool, choose]);

  const canLeave =
    asked !== null || reshaping !== null || tool !== "count-select" || selected.size > 0;

  const only = useMemo((): CellRef | null => {
    const [first = null] = selected;
    return selected.size === 1 ? first : null;
  }, [selected]);

  return {
    tool,
    pickTool,
    selected,
    only,
    walking,
    asked,
    reshaping,
    setReshaping,
    keepReshaped,
    group,
    setGroup,
    hiding,
    setHiding,
    note,
    goTo,
    offer,
    walk,
    setState,
    letCutoffDecide,
    merge: () => void merge(now.current.selected),
    commit,
    pickAt,
    pickBox: (a: Point, b: Point, adds: boolean) => {
      if (index === null) return;
      const inside = (x: number, y: number) =>
        x >= Math.min(a.x, b.x) &&
        x <= Math.max(a.x, b.x) &&
        y >= Math.min(a.y, b.y) &&
        y <= Math.max(a.y, b.y);
      take([...numbersOf(rowsInBox(index, a, b)), ...editsInside(inside)], adds);
    },
    pickLoop: (loop: readonly Point[], adds: boolean) => {
      if (index === null) return;
      const ring = loop.flatMap((point) => [point.x, point.y]);
      take(
        [
          ...numbersOf(rowsInLoop(index, loop)),
          ...editsInside((x, y) => insideShape({ ring }, x, y)),
        ],
        adds,
      );
    },
    draw: (outline: readonly number[]) => {
      const side = (outlineArea(outline)?.width ?? 0) / 2;
      if (side > widestOutline)
        setNote(t`That outline is too large for one cell. Zoom in and draw it again.`);
      else setAsked({ outline, hides: [], drop: [] });
    },
    undo,
    nudgeCutoff,
    leave,
    canLeave,
    stateOf,
  };
}

export type CountToolset = ReturnType<typeof useCountTools>;

function editsAt(
  edits: readonly { readonly key: string; readonly outline: readonly number[] }[],
  at: Point,
): string[] {
  return edits
    .filter((edit) => insideShape({ ring: edit.outline }, at.x, at.y))
    .map((edit) => edit.key);
}
