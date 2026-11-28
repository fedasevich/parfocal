import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createFakeSam, fakePatch } from "../src/aiseg/fake-sam.ts";
import {
  createSmartSession,
  type SmartReader,
  type SmartSnapshot,
} from "../src/aiseg/smart-session.ts";

const slide = { width: 8000, height: 8000 };

function readerWithEdgeFirstPatch(edgeStart: { x: number; y: number }): SmartReader {
  let reads = 0;
  return {
    read(query) {
      reads += 1;
      const at = reads === 1 ? { ...query, ...edgeStart } : query;
      return Promise.resolve({ patch: fakePatch(slide, at) });
    },
  };
}

function open(reader: SmartReader) {
  let snapshot: SmartSnapshot | null = null;
  const session = createSmartSession({
    slideId: "s",
    reader,
    sam: createFakeSam(),
    onChange: (next) => {
      snapshot = next;
    },
  });
  return { session, last: () => snapshot };
}

describe("Shift points near the first click", () => {
  it("adds a positive point that lies just outside the patch of the first click", async () => {
    const click = { x: 4000, y: 4000 };
    const reader = readerWithEdgeFirstPatch({ x: click.x - 255, y: click.y });
    const { session, last } = open(reader);
    await session.press({ kind: "point", at: click, positive: true, extend: false });
    for (const dx of [3, 6, 9]) {
      await session.press({
        kind: "point",
        at: { x: click.x + 250 + dx, y: click.y },
        positive: true,
        extend: true,
      });
    }
    assert.equal(last()?.phase, "ready");
    assert.equal(last()?.live?.prompts.points.length, 4);
  });
});
