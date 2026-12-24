import { createObjectDrawing, type DrawnObject } from "../../src/index.ts";
import { mountSlideViewport } from "../../src/viv/index.ts";

const chunks = 38;
const cellsPerChunk = 1104;
const corners = 14;
const pitch = 50;
const classes = ["tumor", "stroma", "immune", "other"] as const;
const steps = 60;

export interface OpacitySample {
  readonly frames: readonly number[];
  readonly stepMs: readonly number[];
  readonly longTasksMs: number;
}

function cellsOf(chunk: number, centre: { x: number; y: number }): DrawnObject[] {
  const side = Math.ceil(Math.sqrt(cellsPerChunk));
  const across = Math.ceil(Math.sqrt(chunks));
  const left = centre.x + ((chunk % across) - across / 2) * side * pitch;
  const top = centre.y + (Math.floor(chunk / across) - across / 2) * side * pitch;
  return Array.from({ length: cellsPerChunk }, (_, cell) => {
    const x = left + (cell % side) * pitch;
    const y = top + Math.floor(cell / side) * pitch;
    const ring = new Float32Array(corners * 2);
    for (let corner = 0; corner < corners; corner++) {
      const angle = (corner / corners) * 2 * Math.PI;
      ring[corner * 2] = x + Math.cos(angle) * 16;
      ring[corner * 2 + 1] = y + Math.sin(angle) * 16;
    }
    return {
      id: `${chunk}:${cell}`,
      kind: "cell",
      ring,
      className: classes[cell % classes.length] ?? "other",
      score: ((cell % 20) + 1) / 20,
    };
  });
}

async function measure(url: string): Promise<OpacitySample> {
  const container = document.querySelector<HTMLElement>("#viewer");
  if (container === null) throw new Error("No viewer element");
  const view = mountSlideViewport({
    container,
    slideId: "bench",
    resolve: () => ({ formatId: "generic-tiff", url }),
  });
  await view.ready;
  const slide = view.engine.getSlide();
  if (slide === null) throw new Error("No slide is open");
  const centre = { x: slide.width / 2, y: slide.height / 2 };
  view.engine.setCamera({ ...centre, zoom: -1 });
  const drawings = Array.from({ length: chunks }, (_, chunk) => {
    const drawing = createObjectDrawing({ id: `chunk-${chunk}`, host: view.engine });
    drawing.setObjects(cellsOf(chunk, centre));
    return drawing;
  });
  await view.route()?.whenIdle();
  let longTasksMs = 0;
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) longTasksMs += entry.duration;
  });
  observer.observe({ entryTypes: ["longtask"] });
  const frames: number[] = [];
  const stepMs: number[] = [];
  let last = await new Promise<number>(requestAnimationFrame);
  for (let step = 0; step < steps; step++) {
    const started = performance.now();
    for (const drawing of drawings) drawing.setChoices({ opacity: 95 - step });
    await Promise.resolve();
    await Promise.resolve();
    stepMs.push(performance.now() - started);
    const time = await new Promise<number>(requestAnimationFrame);
    frames.push(time - last);
    last = time;
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
  observer.disconnect();
  return { frames, stepMs, longTasksMs };
}

declare global {
  interface Window {
    measureOpacity: typeof measure;
  }
}

window.measureOpacity = measure;
