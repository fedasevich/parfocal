import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { DrawnObject } from "../../src/index.ts";

class FakeImageData {}

Object.assign(globalThis, { ImageData: FakeImageData });

const root = process.argv[2] ?? new URL("../../src", import.meta.url).pathname;
const { defaultDrawSettings, drawObjectOverlays } = (await import(
  `${root}/index.ts`
)) as typeof import("../../src/index.ts");
const { createOverlayLayerBuilder } = (await import(
  `${root}/overlay/deck/overlay-layers.ts`
)) as typeof import("../../src/overlay/deck/overlay-layers.ts");
const { buildVectorInstances } = (await import(
  `${root}/custom-webgpu/vector-instances.ts`
)) as typeof import("../../src/custom-webgpu/vector-instances.ts");

const count = 100_000;
const corners = 14;
const perRow = 316;
const pitch = 28;
const rounds = 9;

const objects = Array.from({ length: count }, (_, index): DrawnObject => {
  const x = (index % perRow) * pitch;
  const y = Math.floor(index / perRow) * pitch;
  const ring = new Float32Array(corners * 2);
  for (let corner = 0; corner < corners; corner++) {
    const angle = (corner / corners) * 2 * Math.PI;
    ring[corner * 2] = x + Math.cos(angle) * 10;
    ring[corner * 2 + 1] = y + Math.sin(angle) * 8;
  }
  return { id: `${index}`, kind: "region", ring, className: "tumor", score: 0.9 };
});

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[values.length >> 1]?.toFixed(1);

const times: Record<string, number[]> = { batch: [], layers: [], step: [], webgpu: [] };
const timed = <T>(name: string, run: () => T): T => {
  const from = performance.now();
  const result = run();
  times[name]?.push(performance.now() - from);
  return result;
};

const draw = () =>
  drawObjectOverlays({
    id: "plain",
    objects,
    settings: { ...defaultDrawSettings, draw: "fill" },
  });

const digest = createHash("sha256");
let bytes = 0;
for (let round = 0; round < rounds; round++) {
  const { overlays } = timed("batch", draw);
  const builder = createOverlayLayerBuilder();
  const build = (at: number, moving = false) =>
    builder.build(overlays, 4, [at, 0, at + 480, 270], moving).map(({ props }) => {
      const { data } = props as unknown as { data: { length: number } };
      return data.length;
    });
  timed("layers", () => build(0));
  timed("step", () => build(3000));
  const [overlay] = overlays;
  if (overlay?.shapes.polygons === undefined) throw new Error("Nothing was drawn");
  const { shapes } = overlay;
  const instances = timed("webgpu", () => buildVectorInstances(shapes));
  if (round > 0) continue;
  const { positions, starts, colors, holeStarts, indices } = overlay.shapes.polygons;
  for (const part of [positions, starts, colors, holeStarts, indices]) {
    bytes += part.byteLength;
    digest.update(new Uint8Array(part.buffer, part.byteOffset, part.byteLength));
  }
  bytes += instances.data.byteLength;
  digest.update(new Uint8Array(instances.data));
}

const collect = async () => {
  for (let turn = 0; turn < 4; turn++) {
    globalThis.gc?.();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};
await collect();
const before = process.memoryUsage();
const kept = draw();
await collect();
const after = process.memoryUsage();
const grown = after.heapUsed + after.arrayBuffers - before.heapUsed - before.arrayBuffers;

console.log(
  JSON.stringify({
    batchMs: median(times.batch ?? []),
    layersMs: median(times.layers ?? []),
    stepMs: median(times.step ?? []),
    webgpuMs: median(times.webgpu ?? []),
    typedMb: (bytes / 1e6).toFixed(2),
    keptMb: (grown / 1e6).toFixed(2),
    overlays: kept.overlays.length,
    digest: digest.digest("hex").slice(0, 16),
  }),
);
