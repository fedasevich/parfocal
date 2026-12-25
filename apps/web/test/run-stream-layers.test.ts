import assert from "node:assert/strict";
import { test } from "node:test";
import { createRunLayers } from "../src/viewer/run-stream-layers.ts";
import type { PolygonBatch, SceneBlock } from "../src/viewer/viewer-engine.ts";

function squares(count: number): PolygonBatch {
  const positions = new Float32Array(count * 8);
  const starts = new Uint32Array(count + 1);
  for (let index = 0; index < count; index += 1) {
    positions.set([0, 0, 9, 0, 9, 9, 0, 9], index * 8);
    starts[index + 1] = (index + 1) * 4;
  }
  return { positions, starts, colors: new Uint8Array(count * 4), count } as never;
}

const block = (id: string, count: number) => ({ id, batch: squares(count) }) as SceneBlock;

function setUp() {
  const details = new Map<string, unknown>();
  const note = (overlay: unknown) => {
    const { id, shapes } = overlay as { id: string; shapes: { detail?: unknown } };
    details.set(id, shapes.detail);
  };
  const layers = createRunLayers({
    registerOverlay: (overlay: unknown) => {
      note(overlay);
      return { update: note, unregister: () => undefined };
    },
  } as never);
  return { details, layers, marks: squares(0) };
}

test("a block drawn early gets the detail level of the blocks that came later", () => {
  const { details, layers, marks } = setUp();
  const early = block("a", 200);
  layers.draw([early], marks);
  assert.equal(details.get("run-stream:a"), undefined);
  layers.draw([early, block("b", 1000)], marks);
  assert.notEqual(details.get("run-stream:b"), undefined);
  assert.equal(details.get("run-stream:a"), details.get("run-stream:b"));
});

test("many small blocks share one detail level", () => {
  const { details, layers, marks } = setUp();
  layers.draw(
    [1, 2, 3, 4, 5].map((id) => block(`${id}`, 300)),
    marks,
  );
  assert.equal((details.get("run-stream:1") as { count: number }).count, 1500);
});
