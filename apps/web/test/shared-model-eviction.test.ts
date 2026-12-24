import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type SamEncoded, SamMissingEmbeddingError } from "@parfocal/viewer-engine";
import { createFakeReader, createFakeSam } from "../src/aiseg/fake-sam.ts";
import { createSmartSession } from "../src/aiseg/smart-session.ts";

const slide = { width: 4096, height: 4096 };
const click = (x: number, y: number) =>
  ({ kind: "point", at: { x, y }, positive: true, extend: false }) as const;

function engineOfOne() {
  const fake = createFakeSam();
  let held: string | null = null;
  const sam = {
    ...fake,
    encode(id: string): Promise<SamEncoded> {
      fake.encodes.push(id);
      const evicted = held === null || held === id ? [] : [held];
      held = id;
      return Promise.resolve({ id, ms: 1, evicted });
    },
    prompt(id: string, prompt: Parameters<typeof fake.prompt>[1]) {
      if (id !== held)
        return Promise.reject(new SamMissingEmbeddingError(`No embedding for ${id}`));
      return fake.prompt(id, prompt);
    },
  };
  return sam;
}

function open() {
  const sam = engineOfOne();
  const rings: (Float32Array | null)[] = [];
  const session = createSmartSession({
    slideId: "slide-1",
    reader: createFakeReader(slide),
    sam,
    onChange: () => undefined,
    onHover: (ring) => rings.push(ring),
  });
  return { sam, session, rings };
}

describe("smart select when another tool pushed its area out of the model", () => {
  it("encodes the area again and answers the click", async () => {
    const { sam, session } = open();
    await session.prewarm({ x: 1000, y: 1000 });
    await sam.encode("region:1:0");
    await session.press(click(1000, 1000));
    assert.equal(session.snapshot().phase, "ready");
    assert.ok(session.snapshot().live?.ring);
    assert.equal(sam.encodes.length, 3);
    session.close();
  });

  it("encodes the area again under a resting pointer and previews on the next move", async () => {
    const { sam, session, rings } = open();
    await session.prewarm({ x: 1000, y: 1000 });
    await sam.encode("region:1:0");
    await session.hover({ x: 1000, y: 1000 });
    assert.equal(sam.encodes.length, 3);
    await session.hover({ x: 1001, y: 1000 });
    assert.ok(rings.at(-1));
    session.close();
  });
});
