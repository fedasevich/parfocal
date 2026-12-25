import { cancelModelRun } from "@parfocal/api-client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createVectorOverlay,
  type DetailSize,
  finishedTileMarks,
  httpRunStreamSource,
  lodMinShapes,
  lodStats,
  type OverlayRegistration,
  type PolygonBatch,
  type Rgba,
  type RunProgress,
  RunStream,
  type SceneBlock,
  StreamedScene,
  type ViewerEngine,
} from "./viewer-engine.ts";

const runStreamOverlayPrefix = "run-stream:";
const watchedStatuses = ["queued", "running"] as const;
const finishedStatuses = ["done", "cancelled", "cancelling"] as const;
const tilesOverlayId = `${runStreamOverlayPrefix}finished-tiles`;
const tileMarkColor: Rgba = [64, 160, 220, 48];
const classColors: readonly Rgba[] = [
  [214, 69, 65, 210],
  [65, 131, 215, 210],
  [46, 160, 67, 210],
  [230, 160, 40, 210],
  [150, 80, 200, 210],
];

export type RunStreamPhase = "idle" | "streaming" | "ended" | "failed";

export type RunStreamState = {
  readonly phase: RunStreamPhase;
  readonly runId: string | null;
  readonly progress: RunProgress | null;
  readonly drawn: number;
  readonly tiles: RunProgress["tiles"];
};

export type RunStreamControls = RunStreamState & {
  readonly cancel: () => Promise<boolean>;
  readonly watchNow: () => Promise<void>;
  readonly loadLast: () => Promise<boolean>;
  readonly release: () => void;
};

const idle: RunStreamState = { phase: "idle", runId: null, progress: null, drawn: 0, tiles: [] };

function detailOf(blocks: readonly SceneBlock[]): DetailSize | null {
  const full = blocks.find((block) => block.batch.count >= lodMinShapes);
  return full ? { count: full.batch.count, size: lodStats(full.batch).nucleusSize } : null;
}

type Shown = { registration: OverlayRegistration; batch: PolygonBatch };

const colorOf = (classIndex: number): Rgba =>
  classColors[classIndex % classColors.length] ?? [0, 0, 0, 255];

export function useRunStream(options: {
  readonly engine: ViewerEngine;
  readonly projectId: string;
  readonly slideId: string;
}): RunStreamControls {
  const { engine, projectId, slideId } = options;
  const [state, setState] = useState<RunStreamState>(idle);
  const stream = useRef<RunStream | null>(null);
  const shown = useRef(new Map<string, Shown>());
  const attached = useRef(new Set<string>());
  const detail = useRef<DetailSize | null>(null);

  const show = useCallback(
    (id: string, batch: PolygonBatch, size: DetailSize | null = null) => {
      const shapes = { polygons: batch, ...(size ? { detail: size } : {}) };
      const overlay = createVectorOverlay({ id, kind: "nuclei", shapes });
      const before = shown.current.get(id);
      if (before === undefined) {
        shown.current.set(id, { registration: engine.registerOverlay(overlay), batch });
        return;
      }
      if (before.batch === batch) return;
      before.registration.update(overlay);
      shown.current.set(id, { registration: before.registration, batch });
    },
    [engine],
  );

  const clear = useCallback(() => {
    for (const entry of shown.current.values()) entry.registration.unregister();
    shown.current.clear();
    detail.current = null;
  }, []);

  useEffect(
    () => () => {
      stream.current?.close();
      stream.current = null;
      clear();
      setState(idle);
    },
    [clear],
  );

  const draw = useCallback(
    (blocks: readonly SceneBlock[]) => {
      const live = new Set(blocks.map((block) => `${runStreamOverlayPrefix}${block.id}`));
      for (const [id, entry] of shown.current) {
        if (id !== tilesOverlayId && !live.has(id)) {
          entry.registration.unregister();
          shown.current.delete(id);
        }
      }
      detail.current ??= detailOf(blocks);
      for (const block of blocks) {
        show(`${runStreamOverlayPrefix}${block.id}`, block.batch, detail.current);
      }
      const tiles = stream.current?.progress().tiles ?? [];
      show(tilesOverlayId, finishedTileMarks(tiles, tileMarkColor));
      const drawn = blocks.reduce((sum, block) => sum + block.batch.count, 0);
      setState((before) => ({ ...before, drawn, tiles }));
    },
    [show],
  );

  const attach = useCallback(
    (runId: string) => {
      if (stream.current !== null || attached.current.has(runId)) return;
      attached.current.add(runId);
      const base = `/api/projects/${projectId}/model-runs/${runId}`;
      void (async () => {
        let next: RunStream | null = null;
        const settle = (change: Partial<RunStreamState>) => {
          if (next !== null && stream.current !== next) return;
          stream.current = null;
          setState((before) => ({ ...before, ...change }));
        };
        try {
          clear();
          next = new RunStream({
            lineage: runId,
            scene: new StreamedScene(),
            source: httpRunStreamSource({
              areasUrl: (after) => `${base}/areas?after=${after}`,
              tileUrl: (unit) => `${base}/tiles/${unit}`,
              cancel: async () => {
                await cancelModelRun(projectId, runId);
              },
              colorOf,
            }),
            onRebuild: draw,
            onProgress: (progress) => setState((before) => ({ ...before, progress })),
          });
          stream.current = next;
          setState({ ...idle, phase: "streaming", runId });
          const ended = await next.start();
          settle({ phase: "ended", progress: ended });
        } catch {
          settle({ phase: "failed" });
        }
      })();
    },
    [projectId, clear, draw],
  );

  const find = useCallback(
    async (statuses: readonly string[]): Promise<string | null> => {
      const query = new URLSearchParams({ slide_id: slideId, limit: "1" });
      for (const status of statuses) query.append("status", status);
      const response = await fetch(`/api/projects/${projectId}/model-runs?${query}`, {
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error(`The runs of the slide answered ${response.status}`);
      const runs = (await response.json()) as unknown;
      if (!Array.isArray(runs)) return null;
      const found = (runs as readonly Partial<ListedRun>[]).find(
        (run) =>
          typeof run.id === "string" &&
          run.slide_id === slideId &&
          statuses.some((status) => status === run.status),
      );
      return found?.id ?? null;
    },
    [projectId, slideId],
  );

  const watchNow = useCallback(async () => {
    if (stream.current !== null) return;
    const id = await find(watchedStatuses).catch(() => null);
    if (id !== null) attach(id);
  }, [find, attach]);

  useEffect(() => {
    void watchNow();
    const lookWhenShown = () => {
      if (document.visibilityState === "visible") void watchNow();
    };
    document.addEventListener("visibilitychange", lookWhenShown);
    return () => document.removeEventListener("visibilitychange", lookWhenShown);
  }, [watchNow]);

  const loadLast = useCallback(async (): Promise<boolean> => {
    if (stream.current !== null) return true;
    const id = await find(finishedStatuses);
    if (id === null) return false;
    attached.current.delete(id);
    attach(id);
    return true;
  }, [find, attach]);

  const cancel = useCallback(() => {
    const running = stream.current;
    if (running === null) return Promise.resolve(true);
    return running.cancel().then(
      () => true,
      () => false,
    );
  }, []);

  const release = useCallback(() => {
    stream.current?.close();
    stream.current = null;
    clear();
    setState(idle);
  }, [clear]);

  return { ...state, cancel, watchNow, loadLast, release };
}

type ListedRun = { id: string; slide_id: string; status: string };

export function runStreamVisible(state: RunStreamState): boolean {
  if (state.phase === "streaming") return true;
  if (state.phase === "failed") return state.progress !== null;
  return state.phase === "ended" && state.progress !== null;
}
