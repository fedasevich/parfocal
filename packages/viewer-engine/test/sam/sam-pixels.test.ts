import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { samFrame, samPixels } from "../../src/index.ts";

const width = 40;
const height = 30;
const rgb = Uint8Array.from({ length: width * height * 3 }, (_, index) => (index * 37) % 256);
const frame = samFrame({ x: 0, y: 0, width, height, downsample: 1 });

describe("the encoder input", () => {
  it("keeps every value of the resized and normalised patch", () => {
    const pixels = samPixels(rgb, frame);
    const digest = createHash("sha256").update(new Uint8Array(pixels.buffer)).digest("hex");
    assert.equal(digest, "87434acba4a2937a42f8fb82d467d1f9059ebf4a580f0afad2d1bff06e5105f2");
  });

  it("stretches each source row once instead of once for every row of the model input", () => {
    let reads = 0;
    const counted = new Proxy(rgb, {
      get(target, key): unknown {
        reads += 1;
        return Reflect.get(target, key, target) as unknown;
      },
    });
    samPixels(counted, frame);
    assert.ok(reads <= (height + 1) * frame.fittedWidth * 6, `${reads} reads`);
  });
});
