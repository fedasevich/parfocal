import { cancelModelRun } from "@parfocal/api-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRunLayers } from "./run-stream-layers.ts";
import {
  finishedTileMarks,
  httpRunStreamSource,
  type Rgba,
  type RunProgress,
  RunStream,
  type SceneBlock,
  StreamedScene,
  type ViewerEngine,
} from "./viewer-engine.ts";

const watchedStatuses = ["queued", "running"] as const;
const finishedStatuses = ["done", "cancelled", "cancelling"] as const;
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
  const layers = useMemo(() => createRunLayers(engine), [engine]);
  const attached = useRef(new Set<string>());

  useEffect(
    () => () => {
      stream.current?.close();
      stream.current = null;
      layers.clear();
      setState(idle);
    },
    [layers],
  );

  const draw = useCallback(
    (blocks: readonly SceneBlock[]) => {
      const tiles = stream.current?.progress().tiles ?? [];
      layers.draw(blocks, finishedTileMarks(tiles, tileMarkColor));
      const drawn = blocks.reduce((sum, block) => sum + block.batch.count, 0);
      setState((before) => ({ ...before, drawn, tiles }));
    },
    [layers],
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
          layers.clear();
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
    [projectId, layers, draw],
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
    layers.clear();
    setState(idle);
  }, [layers]);

  return { ...state, cancel, watchNow, loadLast, release };
}

type ListedRun = { id: string; slide_id: string; status: string };

export function runStreamVisible(state: RunStreamState): boolean {
  if (state.phase === "streaming") return true;
  if (state.phase === "failed") return state.progress !== null;
  return state.phase === "ended" && state.progress !== null;
}
