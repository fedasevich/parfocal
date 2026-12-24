import assert from "node:assert/strict";
import { it } from "node:test";
import type { DecodeRequest } from "../../src/decode/protocol.ts";
import { startDecodeWorker } from "../../src/decode/worker-runtime.ts";
import type { PixelSourceRegistry } from "../../src/pixel-source/registry.ts";
import type { SlideIndex } from "../../src/pixel-source/types.ts";
import { createWorkerRegionReader, type DecodeWorker } from "../../src/viv/index.ts";

const levels = [
  { downsample: 1, width: 512, height: 256, tileOffsetGaps: [16, 0], tileByteCounts: [9, 7] },
];

function inProcessWorker(registry: PixelSourceRegistry): DecodeWorker {
  const { port1, port2 } = new MessageChannel();
  startDecodeWorker(port2, registry);
  port1.start();
  port2.start();
  return {
    postMessage: (message: DecodeRequest, transfer: Transferable[]) =>
      port1.postMessage(message, transfer),
    addEventListener: (type: string, listener: (event: never) => void) =>
      port1.addEventListener(type, listener as (event: Event) => void),
    terminate: () => port1.close(),
  };
}

it("walks the slide index once on the page however many workers open the slide", async () => {
  let walks = 0;
  const index: SlideIndex = {
    formatId: "generic-tiff",
    micronsPerPixel: null,
    get levels() {
      walks++;
      return levels;
    },
  };
  const received: (SlideIndex | undefined)[] = [];
  const registry = {
    open: (asked: { readonly index?: SlideIndex }) => {
      received.push(asked.index);
      return Promise.reject(new Error("not needed here"));
    },
  } as unknown as PixelSourceRegistry;
  const reader = createWorkerRegionReader({
    request: { formatId: "generic-tiff", url: "https://slides.example/slide.tiff", index },
    size: 6,
    spawn: () => inProcessWorker(registry),
  });
  try {
    await assert.rejects(reader.ready);
    while (received.length < 6) await new Promise((resolve) => setTimeout(resolve, 1));
    assert.equal(walks, 1);
    for (const each of received) {
      assert.deepEqual(each, { formatId: "generic-tiff", micronsPerPixel: null, levels });
    }
  } finally {
    reader.dispose();
  }
});
