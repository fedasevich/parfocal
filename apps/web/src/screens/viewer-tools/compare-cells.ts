import { getGetCellChunkUrl, getGetCellSummaryUrl, useGetResultSet } from "@parfocal/api-client";
import { useEffect, useState } from "react";
import { chunkCells, summaryCells } from "../../viewer/stage-geometry.ts";
import type { StillObject } from "../../viewer/still-engine.tsx";
import { httpCellSource, PagedCells } from "../../viewer/viewer-engine.ts";
import { okData } from "../placeholder.tsx";

const sameOrigin: typeof fetch = (input, init) =>
  fetch(input, { ...init, credentials: "same-origin" });

const wholeSlide: [number, number, number, number] = [-1e9, -1e9, 1e9, 1e9];

export type SetCells = {
  readonly objects: readonly StillObject[];
  readonly draw: "outline" | "dots";
};

function stillCellsOf(
  cells: readonly {
    id: string;
    ring: ArrayLike<number>;
    className: string;
    score: number;
  }[],
): StillObject[] {
  return cells.map((cell) => ({
    id: cell.id,
    ring: cell.ring,
    inSlide: true,
    className: cell.className,
    score: cell.score,
    decision: null,
  }));
}

export function useSetCells(setId: string | undefined): SetCells | null {
  const detail = okData(
    useGetResultSet(setId ?? "", { query: { enabled: setId !== undefined } }).data,
  );
  const hasCells = setId !== undefined && (detail?.cell_count ?? 0) > 0;
  const [loaded, setLoaded] = useState<{ setId: string; cells: SetCells } | null>(null);
  useEffect(() => {
    if (!hasCells || setId === undefined) return;
    const aborter = new AbortController();
    let opened: PagedCells | null = null;
    PagedCells.open(
      httpCellSource(
        getGetCellSummaryUrl(setId),
        (index) => getGetCellChunkUrl(setId, index),
        sameOrigin,
      ),
      { signal: aborter.signal },
    ).then(
      async (paged) => {
        if (aborter.signal.aborted) return paged.close();
        opened = paged;
        if (paged.paged) {
          setLoaded({
            setId,
            cells: {
              objects: stillCellsOf(summaryCells(setId, paged.summary)),
              draw: "dots",
            },
          });
          return;
        }
        await paged.show(wholeSlide);
        if (aborter.signal.aborted) return;
        setLoaded({
          setId,
          cells: { objects: stillCellsOf(chunkCells(setId, paged, [])), draw: "outline" },
        });
      },
      (error: unknown) => {
        if (!aborter.signal.aborted) console.error("compare cells failed", error);
      },
    );
    return () => {
      aborter.abort();
      opened?.close();
    };
  }, [hasCells, setId]);
  return hasCells && loaded?.setId === setId ? loaded.cells : null;
}
