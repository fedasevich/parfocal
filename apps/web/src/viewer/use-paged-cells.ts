import { getGetCellChunkUrl, getGetCellSummaryUrl } from "@parfocal/api-client";
import { useEffect, useRef, useState } from "react";
import { httpCellSource, PagedCells } from "./viewer-engine.ts";

const cellRetryMs = 2000;
const cellRetryLimit = 5;

const sameOrigin: typeof fetch = (input, init) =>
  fetch(input, { ...init, credentials: "same-origin" });

export function useStageSize() {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = frame.current;
    if (node === null) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { frame, size };
}

export function usePagedCells(setId: string, onFailed: () => void) {
  const [paged, setPaged] = useState<PagedCells | null>(null);
  const [version, setVersion] = useState(0);
  const failed = useRef(onFailed);
  failed.current = onFailed;
  useEffect(() => {
    let frame = 0;
    const redraw = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setVersion((value) => value + 1);
      });
    };
    const aborter = new AbortController();
    let opened: PagedCells | null = null;
    let timer = 0;
    const open = (failures: number): Promise<void> =>
      PagedCells.open(
        httpCellSource(
          getGetCellSummaryUrl(setId),
          (index) => getGetCellChunkUrl(setId, index),
          sameOrigin,
        ),
        { signal: aborter.signal, onChange: redraw },
      ).then(
        (cells) => {
          if (aborter.signal.aborted) return cells.close();
          opened = cells;
          setPaged(cells);
        },
        (error: unknown) => {
          if (aborter.signal.aborted) return;
          console.error("result set cells failed", error);
          if (failures === 0) failed.current();
          if (failures >= cellRetryLimit) return;
          timer = window.setTimeout(() => void open(failures + 1), cellRetryMs * 2 ** failures);
        },
      );
    void open(0);
    return () => {
      aborter.abort();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      opened?.close();
    };
  }, [setId]);
  return { paged, version };
}
