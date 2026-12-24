import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { openOmeZarrSource, type SlideIndex } from "../../src/index.ts";
import { serve } from "./serve.ts";
import { writeZarrFixture } from "./zarr-fixture.ts";

const chunk = 64;
const side = 4;
const size = chunk * side;
const absent = { row: 1, column: 2 };
const answerMs = 40;
const fixture = await writeZarrFixture({
  version: 3,
  dtype: "uint8",
  channels: 3,
  width: size,
  height: size,
  chunk,
  levels: 1,
  missing: [[0, absent.row, absent.column]],
});
const served = await serve({ "/slide": fixture.root });

after(async () => {
  await served.close();
  await fixture.remove();
});

const located: SlideIndex = {
  formatId: "ome-zarr",
  levels: [
    {
      downsample: 1,
      width: size,
      height: size,
      absentTiles: [[absent.row * side + absent.column, 1]],
    },
  ],
};

async function readWhole(index?: SlideIndex) {
  let inFlight = 0;
  let waves = 0;
  let requests = 0;
  const slow: typeof globalThis.fetch = async (input, init) => {
    requests++;
    if (inFlight++ === 0) waves++;
    await new Promise((resolve) => setTimeout(resolve, answerMs));
    try {
      return await fetch(input, init);
    } finally {
      inFlight--;
    }
  };
  const source = await openOmeZarrSource({
    formatId: "ome-zarr",
    url: served.url("/slide"),
    fetch: slow,
    ...(index === undefined ? {} : { index }),
  });
  requests = 0;
  waves = 0;
  const started = performance.now();
  const result = await source.getRaster({ level: 0, window: [0, 0, size, size] });
  const elapsedMs = performance.now() - started;
  source.close();
  assert.ok(!result.absent);
  return { result, waves, requests, elapsedMs };
}

describe("an OME-Zarr window with one absent chunk", () => {
  for (const [title, index] of [
    ["listed as absent by the slide index", located],
    ["found absent by the read", undefined],
  ] as const) {
    it(`asks for its chunks together when the chunk is ${title}`, async () => {
      const { result, waves, requests, elapsedMs } = await readWhole(index);
      console.log(`${title}: ${requests} requests, ${waves} waves, ${elapsedMs.toFixed(0)} ms`);
      const green = result.planes[1];
      assert.equal(green?.[absent.row * chunk * size + absent.column * chunk], 255);
      assert.equal(green?.[3 * chunk * size + 5], fixture.value(0, 1, 5, 3 * chunk));
      assert.equal(green?.[70], fixture.value(0, 1, 70, 0));
      assert.ok(waves <= 2, `${waves} waves for ${requests} requests`);
    });
  }
});
