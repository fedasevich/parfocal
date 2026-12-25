import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type DensityCells, densityOfCells } from "../../src/nuclei/density-of-cells.ts";
import {
  type DensityReply,
  type DensityWorker,
  densityInWorker,
  startDensityWorker,
} from "../../src/nuclei/density-worker.ts";

const count = 5000;
const cells: DensityCells = {
  count,
  x: Float32Array.from({ length: count }, (_, row) => (row * 7919) % 90_000),
  y: Float32Array.from({ length: count }, (_, row) => (row * 104_729) % 70_000),
  score: Uint8Array.from({ length: count }, (_, row) => row % 256),
  diagonal: Uint16Array.from({ length: count }, (_, row) => 20 + (row % 40)),
  colours: Uint8Array.from({ length: 1024 }, (_, at) => (at * 31) % 256),
};

type Listener = (event: { data: never }) => void;

function linkedWorker(answers = true) {
  const toWorker: Listener[] = [];
  const toClient: Listener[] = [];
  const failures: ((event: { message: string }) => void)[] = [];
  const ended = { count: 0 };
  startDensityWorker({
    addEventListener: (_type: string, listener: Listener) => toWorker.push(listener),
    postMessage: (message: DensityReply, transfer: Transferable[]) => {
      const data = structuredClone(message, { transfer }) as never;
      queueMicrotask(() => {
        for (const listener of toClient) listener({ data });
      });
    },
  } as never);
  const worker = {
    addEventListener: (type: string, listener: never) => {
      if (type === "message") toClient.push(listener);
      else failures.push(listener);
    },
    postMessage: (message: DensityCells) => {
      if (!answers) return;
      const data = structuredClone(message) as never;
      queueMicrotask(() => {
        for (const listener of toWorker) listener({ data });
      });
    },
    terminate: () => {
      ended.count += 1;
    },
  } as unknown as DensityWorker;
  return {
    spawn: () => worker,
    ended,
    fail: () => {
      for (const listener of failures) listener({ message: "broken" });
    },
  };
}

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
