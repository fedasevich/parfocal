import {
  createVectorOverlay,
  type DetailSize,
  lodMinShapes,
  lodStats,
  type OverlayRegistration,
  type PolygonBatch,
  type SceneBlock,
  type ViewerEngine,
} from "./viewer-engine.ts";

const runStreamOverlayPrefix = "run-stream:";
const tilesOverlayId = `${runStreamOverlayPrefix}finished-tiles`;

type Shown = {
  readonly registration: OverlayRegistration;
  readonly batch: PolygonBatch;
  readonly detail: DetailSize | null;
};

function detailOf(blocks: readonly SceneBlock[]): DetailSize | null {
  const count = blocks.reduce((sum, block) => sum + block.batch.count, 0);
  if (count < lodMinShapes) return null;
  const largest = blocks.reduce((most, block) =>
    block.batch.count > most.batch.count ? block : most,
  );
  return { count, size: lodStats(largest.batch).nucleusSize };
}

export function createRunLayers(engine: Pick<ViewerEngine, "registerOverlay">) {
  const shown = new Map<string, Shown>();
  let detail: DetailSize | null = null;

  const show = (id: string, batch: PolygonBatch, size: DetailSize | null) => {
    const before = shown.get(id);
    if (before?.batch === batch && before.detail === size) return;
    const shapes = { polygons: batch, ...(size ? { detail: size } : {}) };
    const overlay = createVectorOverlay({ id, kind: "nuclei", shapes });
    const registration = before?.registration ?? engine.registerOverlay(overlay);
    if (before !== undefined) registration.update(overlay);
    shown.set(id, { registration, batch, detail: size });
  };

  return {
    draw: (blocks: readonly SceneBlock[], tileMarks: PolygonBatch) => {
      const live = new Set(blocks.map((block) => `${runStreamOverlayPrefix}${block.id}`));
      for (const [id, entry] of shown) {
        if (id === tilesOverlayId || live.has(id)) continue;
        entry.registration.unregister();
        shown.delete(id);
      }
      detail ??= detailOf(blocks);
      for (const block of blocks) {
        show(`${runStreamOverlayPrefix}${block.id}`, block.batch, detail);
      }
      show(tilesOverlayId, tileMarks, null);
    },
    clear: () => {
      for (const entry of shown.values()) entry.registration.unregister();
      shown.clear();
      detail = null;
    },
  };
}
