import { createVectorOverlay, polygonBatchFromRings } from "../../src/index.ts";
import { mountSlideViewport, type SlideViewport } from "../../src/viv/index.ts";

const chunks = 38;
const cellsPerChunk = 1104;
const cellPitch = 50;
const cellRadius = 16;
const corners = 14;

export interface FrameSample {
  readonly frames: readonly number[];
  readonly longTasksMs: number;
  readonly draws: number;
  readonly redrawMs: number;
}

export interface FadeBench {
  readonly open: (url: string, cells: boolean) => Promise<{ readonly renderer: string }>;
  readonly place: (magnification: number) => Promise<void>;
  readonly start: () => void;
  readonly stop: () => FrameSample;
}

let mounted: SlideViewport | null = null;
let centre = { x: 0, y: 0 };
let running = false;
let frames: number[] = [];
let longTasksMs = 0;
let draws = 0;
let redrawMs = 0;

function view(): SlideViewport {
  if (mounted === null) throw new Error("No slide is open");
  return mounted;
}

function addCells(): void {
  const side = Math.ceil(Math.sqrt(cellsPerChunk)) * cellPitch;
  const across = Math.ceil(Math.sqrt(chunks));
  for (let chunk = 0; chunk < chunks; chunk++) {
    const left = centre.x + ((chunk % across) - across / 2) * side;
    const top = centre.y + (Math.floor(chunk / across) - across / 2) * side;
    const rings = Array.from({ length: cellsPerChunk }, (_, cell) => {
      const perRow = side / cellPitch;
      const x = left + (cell % perRow) * cellPitch;
      const y = top + Math.floor(cell / perRow) * cellPitch;
      const ring = Array.from({ length: corners }, (_unused, corner) => {
        const angle = (corner / corners) * 2 * Math.PI;
        return [x + Math.cos(angle) * cellRadius, y + Math.sin(angle) * cellRadius];
      }).flat();
      return { ring, color: [220, 40, 40, 255] as const };
    });
    view().engine.registerOverlay(
      createVectorOverlay({
        id: `cells-${chunk}`,
        kind: "nuclei",
        shapes: { polygons: polygonBatchFromRings(rings) },
      }),
    );
  }
}

async function findTissue(): Promise<void> {
  const slide = view().engine.getSlide();
  const picture = await view().overview();
  if (slide === null || picture === null) throw new Error("The slide has no overview");
  const block = Math.max(4, Math.round(picture.width / 24));
  let best = -1;
  for (let top = 0; top + block <= picture.height; top += block) {
    for (let left = 0; left + block <= picture.width; left += block) {
      let score = 0;
      for (let y = top; y < top + block; y++) {
        for (let x = left; x < left + block; x++) {
          const at = (y * picture.width + x) * 4;
          const red = picture.rgba[at] ?? 0;
          const green = picture.rgba[at + 1] ?? 0;
          if (red - green > 20 && red > 80) score += 1;
        }
      }
      if (score <= best) continue;
      best = score;
      centre = {
        x: ((left + block / 2) / picture.width) * slide.width,
        y: ((top + block / 2) / picture.height) * slide.height,
      };
    }
  }
}

function tick(time: number): void {
  if (!running) return;
  frames.push(time);
  requestAnimationFrame(tick);
}

new PerformanceObserver((list) => {
  if (running) for (const entry of list.getEntries()) longTasksMs += entry.duration;
}).observe({ entryTypes: ["longtask"] });

const bench: FadeBench = {
  open: async (url, cells) => {
    const container = document.querySelector<HTMLElement>("#viewer");
    if (container === null) throw new Error("No viewer element");
    mounted = mountSlideViewport({
      container,
      slideId: "bench",
      resolve: () => ({ formatId: "generic-tiff", url }),
    });
    await mounted.ready;
    await findTissue();
    const route = mounted.route();
    if (route === null) throw new Error("The Viv route is not shown");
    await route.whenIdle();
    const target = route.deck as unknown as { _drawLayers: (...args: unknown[]) => void };
    const draw = target._drawLayers.bind(route.deck);
    target._drawLayers = (...args) => {
      const started = performance.now();
      draw(...args);
      draws += 1;
      redrawMs += performance.now() - started;
    };
    if (cells) addCells();
    await route.whenIdle();
    const info = (route.deck as unknown as { device?: { info?: { renderer?: string } } }).device;
    return { renderer: info?.info?.renderer ?? "unknown" };
  },
  place: async (magnification) => {
    const { engine } = view();
    engine.setCamera({ ...centre, zoom: engine.getCamera().zoom });
    engine.zoomToMagnification(magnification, undefined, { animate: false });
    await view().route()?.whenIdle();
  },
  start: () => {
    frames = [];
    longTasksMs = 0;
    draws = 0;
    redrawMs = 0;
    running = true;
    requestAnimationFrame(tick);
  },
  stop: () => {
    running = false;
    const deltas = frames.slice(1).map((time, index) => time - (frames[index] ?? time));
    return { frames: deltas, longTasksMs, draws, redrawMs };
  },
};

declare global {
  interface Window {
    fadeBench: FadeBench;
  }
}

window.fadeBench = bench;
