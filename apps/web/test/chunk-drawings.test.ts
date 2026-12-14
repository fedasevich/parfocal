import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ChunkDrawings } from "../src/viewer/chunk-drawings.ts";

type Calls = { built: number[]; cleared: number[]; current: [number, string | null][] };

function recorder() {
  const calls: Calls = { built: [], cleared: [], current: [] };
  const drawings = new ChunkDrawings<{ index: number }>((index) => ({
    setObjects: () => calls.built.push(index),
    setChoices: () => undefined,
    setCurrent: (id) => calls.current.push([index, id]),
    clear: () => calls.cleared.push(index),
  }));
  const objectsOf = (chunk: { index: number }) =>
    Array.from({ length: chunk.index + 1 }, () => ({}) as never);
  return { calls, drawings, objectsOf };
}

const chunks = (...indexes: number[]) => indexes.map((index) => ({ index }));

describe("ChunkDrawings", () => {
  it("builds only the chunks that arrived since the last batch", () => {
    const { calls, drawings, objectsOf } = recorder();
    assert.equal(drawings.sync(chunks(0, 1), objectsOf, "a"), 3);
    calls.built.length = 0;
    assert.equal(drawings.sync(chunks(0, 1, 2, 3), objectsOf, "a"), 10);
    assert.deepEqual(calls.built, [2, 3]);
  });

  it("clears the drawing of an evicted chunk and keeps the rest", () => {
    const { calls, drawings, objectsOf } = recorder();
    drawings.sync(chunks(0, 1, 2), objectsOf, "a");
    calls.built.length = 0;
    drawings.sync(chunks(1, 2), objectsOf, "a");
    assert.deepEqual(calls.cleared, [0]);
    assert.deepEqual(calls.built, []);
    assert.equal(drawings.size, 2);
  });

  it("rebuilds every chunk when the edits or paints change", () => {
    const { calls, drawings, objectsOf } = recorder();
    drawings.sync(chunks(0, 1), objectsOf, "a");
    calls.built.length = 0;
    drawings.sync(chunks(0, 1), objectsOf, "b");
    assert.deepEqual(calls.built, [0, 1]);
  });

  it("rings the picked cell in its own chunk, also when that chunk arrives later", () => {
    const { calls, drawings, objectsOf } = recorder();
    drawings.sync(chunks(0), objectsOf, "a");
    drawings.setCurrent({ chunk: 4, id: "set:9" });
    assert.deepEqual(calls.current, []);
    drawings.sync(chunks(0, 4), objectsOf, "a");
    assert.deepEqual(calls.current, [[4, "set:9"]]);
    drawings.setCurrent({ chunk: 0, id: "set:1" });
    assert.deepEqual(calls.current.slice(1), [
      [4, null],
      [0, "set:1"],
    ]);
  });
});
