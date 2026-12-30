import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChunkDrawings } from "../chunk-drawings.ts";
import { hexToRgba } from "../class-paint.ts";
import type { ViewerModule } from "../magnification-control.tsx";
import { viewportRect } from "../stage-geometry.ts";
import { stateHex } from "../stain/stain-rules.ts";
import {
  type CellChunk,
  cellStates,
  createPointBatch,
  lodDotRadiusPx,
  numberOfRow,
  type PagedCells,
  rowOfNumber,
  type ViewerEngine,
} from "../viewer-engine.ts";
import { type CellGroup, type CellRef, editStateIndex, inGroup } from "./count-model.ts";
import type { CountView } from "./count-store.ts";
import { outerLine } from "./outer-line.ts";

const usualMicrons = 0.25;
const outlinesFromPx = 5;
const fullStrengthFromPx = 14;
const smallCellStrength = 0.6;
const besideOneStrength = 0.45;
const lineMicrons = 0.5;
const secondLineMicrons = 1.4;
const selectedMicrons = 2.4;

type Rgba = readonly [number, number, number, number];

const paints: readonly Rgba[] = cellStates.map(
  (state) => hexToRgba(stateHex[state]) ?? ([138, 138, 138, 255] as const),
);
const selectedPaint: Rgba = [255, 255, 255, 255];
const noPaint: Rgba = [138, 138, 138, 255];

type Drawn = Parameters<ReturnType<ViewerModule["createObjectDrawing"]>["setObjects"]>[0];

const cellOf = (
  id: string,
  ring: Float32Array,
  second: Float32Array | null,
  color: Rgba,
): Drawn[number] => ({
  id,
  kind: "cell",
  ring,
  className: "other",
  classColour: color,
  score: 1,
  ...(second === null ? {} : { parts: [{ ring }, { ring: second }] }),
});

const ringIn = (chunk: CellChunk, local: number) =>
  chunk.points.subarray((chunk.offsets[local] ?? 0) * 2, (chunk.offsets[local + 1] ?? 0) * 2);

function centreOf(ring: ArrayLike<number>): readonly [number, number] {
  let [x, y] = [0, 0];
  for (let at = 0; at + 1 < ring.length; at += 2) {
    x += ring[at] ?? 0;
    y += ring[at + 1] ?? 0;
  }
  const corners = Math.max(1, ring.length >> 1);
  return [x / corners, y / corners];
}

export type OutlinesProps = {
  engine: ViewerEngine;
  module: ViewerModule;
  paged: PagedCells;
  version: number;
  counted: { readonly states: Uint8Array; readonly hidden: Uint8Array };
  view: CountView;
  group: CellGroup;
  selected: ReadonlySet<CellRef>;
  hiding: boolean;
  size: { width: number; height: number };
  opacity: number;
};

export function CountOutlines({
  engine,
  module,
  paged,
  version,
  counted,
  view,
  group,
  selected,
  hiding,
  size,
  opacity,
}: OutlinesProps) {
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const [left, top, width, height] = viewportRect(camera, size);
  const detail = useMemo(() => paged.detail(), [paged]);
  const sizePx = detail.size * 2 ** camera.zoom;
  const rect = [left, top, left + width, top + height] as const;
  const asOutlines = sizePx >= outlinesFromPx && width > 0 && (!paged.paged || paged.fits(rect));
  const perMicron = 1 / (engine.getSlide()?.micronsPerPixel ?? usualMicrons);
  const { states, hidden } = counted;
  const { marks, edits, rules } = view;
  useEffect(() => {
    if (!asOutlines) return;
    paged
      .show([left, top, left + width, top + height])
      .catch((error: unknown) => console.error("the counted cells did not load", error));
  }, [paged, asOutlines, left, top, width, height]);

  const chunks = useMemo(
    () =>
      new ChunkDrawings<CellChunk>((index) =>
        module.createObjectDrawing({ id: `count-chunk-${index}`, host: engine }),
      ),
    [module, engine],
  );
  const added = useMemo(
    () => module.createObjectDrawing({ id: "count-added", host: engine }),
    [module, engine],
  );
  const chosen = useMemo(
    () => module.createObjectDrawing({ id: "count-selected", host: engine }),
    [module, engine],
  );
  const dots = useMemo(() => module.createOverlayController(engine), [module, engine]);
  useEffect(() => () => chunks.clear(), [chunks]);
  useEffect(() => () => added.clear(), [added]);
  useEffect(() => () => chosen.clear(), [chosen]);
  useEffect(() => () => dots.clear(), [dots]);

  const alone = selected.size === 1;
  const strength = asOutlines && sizePx < fullStrengthFromPx ? smallCellStrength : 1;
  const beside = alone && asOutlines ? besideOneStrength : 1;
  const shownOpacity = hiding ? 0 : opacity * strength * beside;
  useEffect(() => {
    const thin = { draw: "outline", width: "1", colorBy: "class", cutoff: 0 };
    chunks.setChoices({ ...thin, opacity: shownOpacity });
    added.setChoices({ ...thin, opacity: shownOpacity });
    chosen.setChoices({ ...thin, width: alone ? "3" : "2", opacity: hiding ? 0 : 100 });
  }, [chunks, added, chosen, shownOpacity, hiding, alone]);

  const outer = useRef(new WeakMap<CellChunk, Map<number, Float32Array>>());
  const outerOf = useCallback(
    (chunk: CellChunk, local: number) => {
      let known = outer.current.get(chunk);
      if (known === undefined) {
        known = new Map();
        outer.current.set(chunk, known);
      }
      let ring = known.get(local);
      if (ring === undefined) {
        ring = outerLine(ringIn(chunk, local), lineMicrons * perMicron);
        known.set(local, ring);
      }
      return ring;
    },
    [perMicron],
  );

  const looksOf = useCallback(
    (chunk: CellChunk) => {
      const looks = new Uint8Array(chunk.count);
      for (let local = 0; local < chunk.count; local++) {
        const cell = chunk.number[local] ?? 0;
        const row = rowOfNumber(paged.summary, cell);
        const state = states[row] ?? 0;
        const byHand = marks.has(cell);
        if (row < 0 || hidden[row] === 1 || !inGroup(group, state, byHand)) looks[local] = 255;
        else looks[local] = state + (byHand ? 16 : 0);
      }
      return looks;
    },
    [paged, states, hidden, marks, group],
  );

  const seen = useMemo(() => {
    if (!asOutlines || version < 0) return [];
    const inView = new Set(
      paged.summary.chunks
        .filter(
          ({ tile }) =>
            tile[0] < left + width * 1.25 &&
            tile[2] > left - width * 0.25 &&
            tile[1] < top + height * 1.25 &&
            tile[3] > top - height * 0.25,
        )
        .map((entry) => entry.chunk),
    );
    return [...paged.cache.chunks()].filter((chunk) => inView.has(chunk.index));
  }, [paged, asOutlines, version, left, top, width, height]);
  const seenKey = seen.map((chunk) => chunk.index).join();
  const seenNow = useRef(seen);
  seenNow.current = seen;

  const [drawn, setDrawn] = useState({ cells: 0, double: 0, as: "none" });
  useEffect(() => {
    if (!asOutlines || seenKey === "") {
      chunks.clear();
      if (!asOutlines) return;
      setDrawn({ cells: 0, double: 0, as: "outlines" });
      return;
    }
    const looks = new Map(seenNow.current.map((chunk) => [chunk, looksOf(chunk)]));
    const cells = chunks.sync(
      seenNow.current,
      (chunk) => {
        const objects: Drawn[number][] = [];
        const look = looks.get(chunk) ?? new Uint8Array(0);
        for (let local = 0; local < chunk.count; local++) {
          const value = look[local] ?? 255;
          if (value === 255) continue;
          const byHand = value >= 16;
          objects.push(
            cellOf(
              String(chunk.number[local] ?? 0),
              outerOf(chunk, local),
              byHand ? outerLine(ringIn(chunk, local), secondLineMicrons * perMicron) : null,
              paints[value % 16] ?? noPaint,
            ),
          );
        }
        return objects;
      },
      (chunk) => keyOf(looks.get(chunk) ?? new Uint8Array(0)),
    );
    let double = 0;
    for (const look of looks.values())
      for (const value of look) if (value >= 16 && value !== 255) double += 1;
    setDrawn({ cells, double, as: "outlines" });
  }, [chunks, asOutlines, seenKey, looksOf, outerOf, perMicron]);

  const shownEdits = useMemo(
    () => edits.filter((edit) => inGroup(group, editStateIndex(edit, rules.cutoffs), true)),
    [edits, group, rules],
  );
  useEffect(() => {
    added.setObjects(
      shownEdits.map((edit) =>
        cellOf(
          edit.key,
          outerLine(edit.outline, lineMicrons * perMicron),
          outerLine(edit.outline, secondLineMicrons * perMicron),
          edit.inside ? (paints[editStateIndex(edit, rules.cutoffs)] ?? noPaint) : noPaint,
        ),
      ),
    );
  }, [added, shownEdits, rules, perMicron]);

  useEffect(() => {
    if (selected.size === 0) {
      chosen.setObjects([]);
      return;
    }
    const rings: Drawn[number][] = [];
    const away = selectedMicrons * perMicron;
    if (seenKey !== "")
      for (const chunk of seenNow.current)
        for (let local = 0; local < chunk.count; local++) {
          const cell = chunk.number[local] ?? 0;
          if (selected.has(cell))
            rings.push(
              cellOf(`s${cell}`, outerLine(ringIn(chunk, local), away), null, selectedPaint),
            );
        }
    for (const edit of shownEdits)
      if (selected.has(edit.key))
        rings.push(cellOf(`s${edit.key}`, outerLine(edit.outline, away), null, selectedPaint));
    chosen.setObjects(rings);
  }, [chosen, selected, seenKey, shownEdits, perMicron]);

  const dotCells = useMemo(() => {
    if (asOutlines) return null;
    const { summary } = paged;
    const positions = new Float32Array(summary.count * 2);
    const colors = new Uint8Array(summary.count * 4);
    let at = 0;
    for (let row = 0; row < summary.count; row++) {
      const state = states[row] ?? 0;
      const cell = numberOfRow(summary, row);
      if (hidden[row] === 1 || !inGroup(group, state, marks.has(cell))) continue;
      positions[at * 2] = summary.x[row] ?? 0;
      positions[at * 2 + 1] = summary.y[row] ?? 0;
      colors.set(selected.has(cell) ? selectedPaint : (paints[state] ?? noPaint), at * 4);
      at += 1;
    }
    return createPointBatch({
      positions: positions.slice(0, at * 2),
      colors: colors.slice(0, at * 4),
    });
  }, [asOutlines, paged, states, hidden, group, marks, selected]);
  const radius = lodDotRadiusPx(sizePx);
  useEffect(() => {
    if (dotCells === null) {
      dots.clear();
      return;
    }
    dots.set(
      module.createVectorOverlay({
        id: "count-dots",
        kind: "nuclei",
        shapes: { points: dotCells },
        style: { pointRadiusPx: radius, casing: null },
        opacity: shownOpacity / 100,
      }),
    );
    setDrawn({ cells: dotCells.count, double: 0, as: "dots" });
  }, [dots, module, dotCells, radius, shownOpacity]);

  const only = selected.size === 1 ? [...selected][0] : undefined;
  const onlyEdit = edits.find((edit) => edit.key === only);
  const onlyRow = typeof only === "number" ? rowOfNumber(paged.summary, only) : -1;
  const centre =
    onlyEdit !== undefined
      ? centreOf(onlyEdit.outline)
      : onlyRow < 0
        ? null
        : ([paged.summary.x[onlyRow] ?? 0, paged.summary.y[onlyRow] ?? 0] as const);
  return (
    <div
      hidden
      data-testid="count-cells"
      data-cells={drawn.cells}
      data-drawn={drawn.as}
      data-hidden={hiding || undefined}
      data-group={group}
      data-selected={selected.size}
      data-looks-at={[left, top, width].map(Math.round).join()}
      data-picked={only ?? ""}
      data-picked-at={
        centre === null || width <= 0
          ? ""
          : [
              ((centre[0] - left) / width) * size.width,
              ((centre[1] - top) / height) * size.height,
            ].join()
      }
      data-double={drawn.double + shownEdits.length}
    />
  );
}

function keyOf(looks: Uint8Array): string {
  let hash = 2166136261;
  for (const look of looks) hash = Math.imul(hash ^ look, 16777619);
  return `${looks.length}:${hash >>> 0}`;
}
