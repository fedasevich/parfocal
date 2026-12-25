import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  type CustomWebGpuRoute,
  createCustomWebGpuRoute,
  type RenderWorkerLike,
} from "../../src/custom-webgpu/custom-webgpu-route.ts";
import {
  type RenderRequest,
  type RenderResponse,
  tileInstanceFloats,
} from "../../src/custom-webgpu/protocol.ts";
import type { PixelSource, RasterRequest } from "../../src/index.ts";
import { pixelSlide } from "../../src/viv/index.ts";

const replacedGlobals = [
  "HTMLElement",
  "document",
  "matchMedia",
  "devicePixelRatio",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const;

const side = 8192;
const tileSize = 256;

class FakeElement {
  append() {}
}

const canvas = {
  style: {},
  clientWidth: 512,
  clientHeight: 512,
  transferControlToOffscreen: () => ({}),
  remove: () => {},
};

let saved: Map<string, PropertyDescriptor | undefined>;
let frames: (() => void)[];
let reducedMotion: boolean;
let clock = 0;
let route: CustomWebGpuRoute | null;

beforeEach(() => {
  frames = [];
  reducedMotion = false;
  clock = 0;
  route = null;
  canvas.clientWidth = 512;
  canvas.clientHeight = 512;
  saved = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  const values: Record<(typeof replacedGlobals)[number], unknown> = {
    HTMLElement: FakeElement,
    document: { createElement: () => canvas },
    matchMedia: (query: string) => ({
      matches: query.includes("reduced-motion") && reducedMotion,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    devicePixelRatio: 1,
    requestAnimationFrame: (callback: () => void) => frames.push(callback),
    cancelAnimationFrame: () => {},
  };
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
});

afterEach(() => {
  route?.destroy();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function level(downsample: number) {
  const size = side / downsample;
  return { downsample, width: size, height: size, tileWidth: tileSize, tileHeight: tileSize };
}

function slideReading(before: (request: RasterRequest) => void) {
  const source: PixelSource = {
    formatId: "generic-tiff",
    levels: [level(1), level(2), level(4), level(8), level(16), level(32)],
    tileSize: { width: tileSize, height: tileSize },
    micronsPerPixel: null,
    photometric: "rgb",
    dtype: "uint8",
    channels: ["red", "green", "blue"].map((name) => ({ name, color: null })) as never,
    getTile: () => Promise.reject(new Error("the route reads windows")),
    getRaster: async (request) => {
      await Promise.resolve();
      before(request);
      const [x0, y0, x1, y1] = request.window ?? [0, 0, 0, 0];
      const plane = new Uint8Array((x1 - x0) * (y1 - y0)).fill(200);
      return { absent: false, width: x1 - x0, height: y1 - y0, planes: [plane, plane, plane] };
    },
    close: () => {},
  };
  return pixelSlide("slide", source);
}

function openRoute(options: { before?: (request: RasterRequest) => void; fadeMs?: number } = {}) {
  const posted: RenderRequest[] = [];
  let answer: (event: MessageEvent<RenderResponse>) => void = () => {};
  const worker = {
    postMessage: (message: RenderRequest) => posted.push(message),
    addEventListener: (type: string, listener: typeof answer) => {
      if (type === "message") answer = listener;
    },
    terminate: () => {},
  } as unknown as RenderWorkerLike;
  const created = createCustomWebGpuRoute(new FakeElement() as unknown as HTMLElement, {
    spawnRenderWorker: () => worker,
    tileFade: {
      now: () => clock,
      ...(options.fadeMs === undefined ? {} : { durationMs: options.fadeMs }),
    },
    onTileError: () => {},
  });
  route = created;
  created.showSlide(slideReading(options.before ?? (() => {})));
  answer({ data: { type: "ready", maxLayers: 1024 } } as MessageEvent<RenderResponse>);

  const step = async () => {
    for (const callback of frames.splice(0)) callback();
    await new Promise((resolve) => setImmediate(resolve));
  };
  const lastFrame = () => {
    const message = posted.findLast((entry) => entry.type === "frame");
    assert.ok(message?.type === "frame");
    const values = new Float32Array(message.frame.tiles);
    return Array.from({ length: message.frame.tileCount }, (_, tile) => ({
      width:
        (values[tile * tileInstanceFloats + 2] ?? 0) - (values[tile * tileInstanceFloats] ?? 0),
      alpha: values[tile * tileInstanceFloats + 7] ?? 0,
    }));
  };
  return {
    route: created,
    posted,
    step,
    lastFrame,
    rest: async () => {
      for (let round = 0; round < 12; round++) {
        clock += 100;
        await step();
      }
    },
  };
}

const middle = { x: side / 2, y: side / 2 };

describe("tiles of the custom WebGPU route", () => {
  it("keeps the coarser tile under a sharp one until its fade is over", async () => {
    const { route: shown, step, rest, lastFrame } = openRoute({ fadeMs: 200 });
    shown.setCamera({ ...middle, zoom: -1 });
    await rest();
    assert.deepEqual(new Set(lastFrame().map((tile) => tile.alpha)), new Set([1]));

    shown.setCamera({ ...middle, zoom: 0 });
    await step();
    await step();
    clock += 50;
    await step();
    const fading = lastFrame().filter((tile) => tile.alpha < 1);
    const under = lastFrame().filter((tile) => tile.alpha === 1);
    assert.equal(fading.length, 4);
    assert.ok(under.length > 0, "nothing is drawn under the tiles that fade in");

    await rest();
    assert.equal(lastFrame().length, 4);
  });

  it("draws a tile at full strength at once when the reader asked for less motion", async () => {
    reducedMotion = true;
    const { route: shown, step, lastFrame } = openRoute();
    shown.setCamera({ ...middle, zoom: 0 });
    await step();
    await step();
    assert.deepEqual(
      lastFrame().map((tile) => tile.alpha),
      [1, 1, 1, 1],
    );
  });

  it("keeps the tiles it holds when the view grows", async () => {
    let reads = 0;
    const {
      route: shown,
      posted,
      step,
      rest,
      lastFrame,
    } = openRoute({
      fadeMs: 0,
      before: () => {
        reads += 1;
      },
    });
    shown.setCamera({ ...middle, zoom: 0 });
    await rest();
    assert.equal(lastFrame().length, 4);
    assert.equal(reads, 4);

    canvas.clientWidth = 1536;
    canvas.clientHeight = 1024;
    shown.redraw();
    await step();
    assert.equal(lastFrame().length, 4);
    await rest();
    assert.equal(lastFrame().length, 24);
    assert.equal(reads, 24);
    const atlases = posted.filter((message) => message.type === "atlas");
    assert.deepEqual(
      atlases.map((message) => message.keep),
      [false, true],
    );
    const layers = posted.flatMap((message) => (message.type === "tile" ? [message.layer] : []));
    assert.equal(new Set(layers).size, 24);
  });

  it("shows the coarser tile where a read failed and reads again after the view was elsewhere", async () => {
    let failing = true;
    let sharpReads = 0;
    const {
      route: shown,
      rest,
      lastFrame,
    } = openRoute({
      fadeMs: 0,
      before: ({ level: read }) => {
        if (read !== 0) return;
        sharpReads += 1;
        if (failing) throw new Error("the network is gone");
      },
    });
    shown.setCamera({ ...middle, zoom: -1 });
    await rest();
    shown.setCamera({ ...middle, zoom: 0 });
    await rest();
    assert.ok(lastFrame().length > 0, "the failed tiles leave a hole");
    assert.equal(sharpReads, 4);

    failing = false;
    shown.setCamera({ ...middle, zoom: -1 });
    await rest();
    shown.setCamera({ ...middle, zoom: 0 });
    await rest();
    assert.equal(sharpReads, 8);
    assert.equal(lastFrame().length, 4);
  });
});
