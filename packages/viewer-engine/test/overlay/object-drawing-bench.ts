import { performance } from "node:perf_hooks";
import { createObjectDrawing, type DrawnObject, type OverlayLayer } from "../../src/index.ts";
import { createOverlayLayerBuilder } from "../../src/overlay/deck/overlay-layers.ts";

class FakeImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;

  constructor(data: Uint8ClampedArray, width: number, height: number) {
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

Object.assign(globalThis, { ImageData: FakeImageData });

const chunks = 38;
const perChunk = 1104;
const corners = 14;
const classes = ["tumor", "stroma", "immune", "other"] as const;

function cell(chunk: number, index: number): DrawnObject {
  const x = chunk * 1000 + (index % 34) * 28;
  const y = Math.floor(index / 34) * 28;
  const ring = new Float32Array(corners * 2);
  for (let corner = 0; corner < corners; corner++) {
    const angle = (corner / corners) * 2 * Math.PI;
    ring[corner * 2] = x + Math.cos(angle) * 10;
    ring[corner * 2 + 1] = y + Math.sin(angle) * 8;
  }
  return {
    id: `${chunk}:${index}`,
    kind: "cell",
    ring,
    className: classes[index % 4] ?? "other",
    score: (index % 20) / 20 + 0.05,
  };
}

const layers = new Map<string, OverlayLayer>();
const host = {
  registerOverlay: (layer: OverlayLayer) => {
    layers.set(layer.id, layer);
    return {
      update: (next: OverlayLayer) => void layers.set(next.id, next),
      invalidate: () => {},
      unregister: () => void layers.delete(layer.id),
    };
  },
};
const builder = createOverlayLayerBuilder();
const drawings = Array.from({ length: chunks }, (_, chunk) => {
  const drawing = createObjectDrawing({ id: `chunk-${chunk}`, host });
  drawing.setObjects(Array.from({ length: perChunk }, (_, index) => cell(chunk, index)));
  return drawing;
});
const draw = () =>
  builder.build([...layers.values()], 1, [0, 0, chunks * 1000, 1000]).map((layer) => {
    const { data } = layer.props as { data: unknown };
    return data;
  });
draw();

function median(label: string, run: (step: number) => void): void {
  const times: number[] = [];
  for (let step = 0; step < 15; step++) {
    const from = performance.now();
    run(step);
    draw();
    times.push(performance.now() - from);
  }
  times.sort((a, b) => a - b);
  console.log(`${label}: median ${times[7]?.toFixed(1)} ms, slowest ${times[14]?.toFixed(1)} ms`);
}

median("one step of the opacity slider", (step) => {
  for (const drawing of drawings) drawing.setChoices({ opacity: 90 - step });
});
median("picking a cell", (step) => {
  drawings[0]?.setCurrent(`0:${step}`);
});
