import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { syntheticDir } from "@parfocal/test-fixtures";
import { openTiffSource } from "../../src/index.ts";
import {
  damagedTileGrey,
  jpeg2000DamagedTileCount,
} from "../../src/pixel-source/tiff/jpeg2000/jpeg2000-decoder.ts";
import { serve } from "./serve.ts";

const served = await serve({ "/synthetic": syntheticDir });

after(async () => {
  await served.close();
});

describe("a JPEG 2000 decoder that could not be loaded", () => {
  it("rejects the tile instead of drawing it grey, and draws it on the next read", async (t) => {
    const source = await openTiffSource({
      formatId: "generic-tiff",
      url: served.url("/synthetic/synthetic-jp2k-33005.tiff"),
    });
    const load = t.mock.method(WebAssembly, "instantiate", () =>
      Promise.reject(new TypeError("Failed to fetch")),
    );
    await assert.rejects(source.getTile({ level: 0, x: 1, y: 1 }));
    assert.equal(load.mock.callCount(), 1);
    load.mock.restore();
    const tile = await source.getTile({ level: 0, x: 1, y: 1 });
    assert.ok(!tile.absent);
    assert.ok(tile.planes.some((plane) => plane.some((sample) => sample !== damagedTileGrey)));
    assert.equal(jpeg2000DamagedTileCount(), 0);
    source.close();
  });
});
