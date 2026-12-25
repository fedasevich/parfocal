import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type DensityCells, densityOfCells } from "../../src/nuclei/density-of-cells.ts";
import { densityInWorker } from "../../src/nuclei/density-worker.ts";
import type { RasterData } from "../../src/overlay/raster-data.ts";
import { linkedOneShot } from "../linked-one-shot.ts";

const count = 5000;
const cells: DensityCells = {
  count,
  x: Float32Array.from({ length: count }, (_, row) => (row * 7919) % 90_000),
  y: Float32Array.from({ length: count }, (_, row) => (row * 104_729) % 70_000),
  score: Uint8Array.from({ length: count }, (_, row) => row % 256),
  diagonal: Uint16Array.from({ length: count }, (_, row) => 20 + (row % 40)),
  colours: Uint8Array.from({ length: 1024 }, (_, at) => (at * 31) % 256),
};

const linkedWorker = (answers = true) =>
  linkedOneShot<DensityCells, RasterData | null>(answers ? densityOfCells : null, (raster) =>
    raster === null ? [] : [raster.rgba.buffer],
  );

describe("density picture in a worker", () => {
  it("gives the same bytes as on the page and ends the worker", async () => {
    const { spawn, ended } = linkedWorker();
    const raster = await densityInWorker(cells, { spawn });
    assert.ok(raster !== null);
    assert.deepEqual(raster, densityOfCells(cells));
    assert.equal(ended.count, 1);
  });

  it("ends the work when the slide is left", async () => {
    const { spawn, ended } = linkedWorker(false);
    const aborter = new AbortController();
    const work = densityInWorker(cells, { spawn, signal: aborter.signal });
    aborter.abort();
    await assert.rejects(work, { name: "AbortError" });
    assert.equal(ended.count, 1);
  });

  it("reports a broken worker and ends it", async () => {
    const { spawn, ended, fail } = linkedWorker(false);
    const work = densityInWorker(cells, { spawn });
    fail();
    await assert.rejects(work, /broken/);
    assert.equal(ended.count, 1);
  });
});
