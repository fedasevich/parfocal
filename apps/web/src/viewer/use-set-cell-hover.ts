import { useMemo, useRef } from "react";
import { type FoundCell, type SetHoverLook, setHoverCell } from "./cell-hover-data.ts";
import { type CellFinder, type HoverHit, useCellFinder } from "./cell-hover-store.ts";
import type { ClassPaint } from "./class-paint.ts";
import { cellAt, pickSlopScreenPixels } from "./result-cell-pick.ts";
import type { HiddenIndexes } from "./stage-geometry.ts";
import { type CellChunk, calibratedShares, type PagedCells } from "./viewer-engine.ts";

const scoreByte = 255;

export function useSetCellHover(
  setId: string,
  paged: PagedCells | null,
  paints: readonly ClassPaint[],
  look: SetHoverLook,
  hiddenIndexes: HiddenIndexes,
) {
  const last = useRef<(HoverHit & { readonly number: number }) | null>(null);
  const { hidden, confidence } = look;
  const largest = useMemo(
    () => (paged === null ? 0 : paged.summary.diagonal.reduce((a, b) => Math.max(a, b), 0)),
    [paged],
  );
  const finder = useMemo((): CellFinder | null => {
    if (paged === null) return null;
    const near = (at: { x: number; y: number }, reach: number) => {
      const room = largest + reach;
      return {
        forEachLive: (visit: Parameters<PagedCells["forEachLive"]>[0]) => {
          for (const chunk of paged.cache.chunks()) {
            const tile = paged.summary.chunks[chunk.index]?.tile;
            if (
              tile !== undefined &&
              (at.x < tile[0] - room ||
                at.y < tile[1] - room ||
                at.x > tile[2] + room ||
                at.y > tile[3] + room)
            )
              continue;
            paged.forEachLiveIn(chunk, (visited, local, classIndex) => {
              const from = (visited.offsets[local] ?? 0) * 2;
              const dx = Math.abs((visited.points[from] ?? 0) - at.x);
              const dy = Math.abs((visited.points[from + 1] ?? 0) - at.y);
              if (dx <= room && dy <= room) visit(visited, local, classIndex);
            });
          }
        },
      };
    };
    const details = (number: number): FoundCell | null => {
      const index = paged.chunkOfCell(number);
      const chunk = index === null ? undefined : paged.cache.get(index);
      const local = chunk === undefined ? -1 : rowIn(chunk, number);
      if (chunk === undefined || local < 0) return null;
      const classes = paged.summary.classes;
      const probs = chunk.probs?.subarray(local * classes, (local + 1) * classes);
      const aiClassIndex = chunk.classIndex[local] ?? 0;
      return {
        number,
        aiClassIndex,
        classIndex: paged.edits.classOf(number, aiClassIndex),
        score: (chunk.score[local] ?? 0) / scoreByte,
        shares:
          probs === undefined || probs.length < 2
            ? null
            : calibratedShares(probs, paged.temperature),
      };
    };
    return {
      first: false,
      at: (at, perPixel) => {
        const reach = pickSlopScreenPixels * perPixel;
        const picked = cellAt(setId, near(at, reach), paints, at, reach, hiddenIndexes);
        const found = picked === null ? null : details(picked.number);
        if (picked === null || found === null) return null;
        const cell = setHoverCell(found, paints, { hidden, confidence });
        const hit = { key: picked.id, cell, ring: picked.ring, number: picked.number };
        last.current = hit;
        return hit;
      },
      byKey: (key) => {
        const kept = last.current;
        if (kept?.key !== key) return null;
        const found = details(kept.number);
        return found === null
          ? null
          : { ...kept, cell: setHoverCell(found, paints, { hidden, confidence }) };
      },
    };
  }, [setId, paged, paints, hidden, confidence, largest, hiddenIndexes]);
  useCellFinder(finder);
}

function rowIn(chunk: CellChunk, number: number): number {
  for (let local = 0; local < chunk.count; local += 1) {
    if (chunk.number[local] === number) return local;
  }
  return -1;
}
