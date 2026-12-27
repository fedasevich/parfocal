import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { syntheticDir } from "@parfocal/test-fixtures";
import { DecodePoolDisposedError } from "../../src/decode/decode-pool.ts";
import { openTiffSource, type PixelResult, type Raster } from "../../src/index.ts";
import {
  boxDownsamplePlane,
  createVivChannelLevels,
  createVivLevels,
  readVivChannelRegion,
  regionKey,
  UnsupportedVivSourceError,
  type VivChannelLevel,
  type VivChannelLevels,
  vivChannelDtype,
  vivChannelLayerProps,
} from "../../src/viv/index.ts";
import { channelSlots } from "../../src/viv/viv-channel-levels.ts";
import { vivSignalAborted } from "../../src/viv/viv-levels.ts";
import { serve } from "../pixel-source/serve.ts";

const served = await serve({ "/synthetic": syntheticDir });

after(async () => {
  await served.close();
});

const open = (file: string, formatId: "generic-tiff" | "ome-tiff" = "ome-tiff") =>
  openTiffSource({ formatId, url: served.url(`/synthetic/${file}`) });

function levelOf(viv: VivChannelLevels, index: number): VivChannelLevel {
  const level = viv.levels[index];
  assert.ok(level !== undefined, `expected level ${index}`);
  return level;
}

function present(result: PixelResult): Raster {
  assert.ok(!result.absent, "expected a present raster");
  return result;
}

describe("Viv levels over a multichannel PixelSource", () => {
  it("describes a 16-bit channel stack as c, y, x levels (synthetic-channels-uint16.ome.tiff)", async () => {
    const source = await open("synthetic-channels-uint16.ome.tiff");
    const viv = createVivChannelLevels(source);
    assert.equal(viv.dtype, "Uint16");
    assert.equal(viv.tileSize, 256);
    const [base] = viv.levels;
    assert.ok(base !== undefined);
    assert.deepEqual(base.shape, [3, 768, 1024]);
    assert.deepEqual(base.labels, ["c", "y", "x"]);
    assert.equal(base.dtype, "Uint16");
    assert.deepEqual(
      viv.ladder.map((level) => level.downsample),
      [1, 2, 4],
    );
    source.close();
  });

  it("describes a one-sample grey TIFF as one white channel (synthetic-grey.tiff)", async () => {
    const source = await open("synthetic-grey.tiff", "generic-tiff");
    assert.equal(source.photometric, "grey");
    const viv = createVivChannelLevels(source);
    assert.equal(viv.dtype, "Uint8");
    assert.deepEqual(
      viv.channels.map((channel) => channel.name),
      ["Grey"],
    );
    assert.deepEqual(levelOf(viv, 0).shape, [1, 768, 1024]);
    const props = vivChannelLayerProps(viv);
    assert.deepEqual(props.colors, [[255, 255, 255]]);
    assert.deepEqual(props.contrastLimits, [[0, 255]]);
    const tile = await levelOf(viv, 0).getTile({ x: 0, y: 0, selection: { c: 0 } });
    assert.equal(tile.data[64 * 256 + 64], 42);
    source.close();
  });

  it("returns the samples of the selected channel only, at their own bit depth", async () => {
    for (const [file, array] of [
      ["synthetic-channels-uint8.ome.tiff", Uint8Array],
      ["synthetic-channels-uint16.ome.tiff", Uint16Array],
    ] as const) {
      const source = await open(file);
      const viv = createVivChannelLevels(source);
      const raster = present(await source.getRaster({ level: 0, window: [256, 256, 512, 512] }));
      for (let c = 0; c < 3; c++) {
        const tile = await viv.levels[0]?.getTile({ x: 1, y: 1, selection: { c } });
        assert.ok(tile !== undefined);
        assert.ok(tile.data instanceof array);
        assert.equal(tile.width, 256);
        assert.deepEqual(Array.from(tile.data), Array.from(raster.planes[c] ?? []));
      }
      source.close();
    }
  });

  it("averages the backing level for a level between two stored ones", async () => {
    const source = await open("synthetic-channels-uint16.ome.tiff");
    const viv = createVivChannelLevels({
      ...source,
      levels: source.levels.filter((level) => Math.round(level.downsample) !== 2),
      getRaster: (request) => source.getRaster(request),
    });
    const tile = await viv.levels[1]?.getTile({ x: 0, y: 0, selection: { c: 1 } });
    assert.ok(tile);
    const finest = present(await source.getRaster({ level: 0, window: [0, 0, 512, 512] }));
    const plane = finest.planes[1];
    assert.ok(plane instanceof Uint16Array);
    const averaged = boxDownsamplePlane(plane, "Uint16", 512, 512, 2, 256, 256);
    assert.deepEqual([tile.width, tile.height], [256, 256]);
    assert.equal(
      averaged.findIndex((value, index) => value !== tile.data[index]),
      -1,
    );
    source.close();
  });

  it("rounds a block mean half up and keeps short edge blocks", () => {
    const plane = Uint16Array.from([1, 2, 3, 65_535, 0, 0, 0, 0, 7, 8, 9, 9]);
    const out = boxDownsamplePlane(plane, "Uint16", 4, 3, 2, 2, 2);
    assert.deepEqual(Array.from(out), [1, 16_385, 8, 9]);
  });

  it("repeats the edge sample when the source is a row or a column short of the output", () => {
    const short = new Uint16Array(4 * 2).fill(4_000);
    const out = boxDownsamplePlane(short, "Uint16", 4, 2, 2, 3, 2);
    assert.deepEqual(Array.from(out), new Array(3 * 2).fill(4_000));
  });

  it("draws no black edge on a level whose backing level is stored a pixel short", async () => {
    const source = await open("synthetic-channels-uint8.ome.tiff");
    const tile = { tileWidth: 256, tileHeight: 256 };
    const levels = [
      { downsample: 1, width: 46_000, height: 32_914, ...tile },
      { downsample: 4, width: 11_500, height: 8_228, ...tile },
    ];
    const viv = createVivChannelLevels(
      { ...source, levels },
      {
        read: (region) => {
          const [x0, y0, x1, y1] = region.window;
          assert.ok(x1 > x0 && y1 > y0, `the window ${region.window.join(",")} is empty`);
          const plane = new Uint8Array((x1 - x0) * (y1 - y0)).fill(200);
          return Promise.resolve({
            data: boxDownsamplePlane(
              plane,
              "Uint8",
              x1 - x0,
              y1 - y0,
              region.residual,
              region.width,
              region.height,
            ),
            width: region.width,
            height: region.height,
          });
        },
      },
    );
    const size = viv.levels[2]?.tileSize ?? 0;
    const bottom = await viv.levels[2]?.getTile({
      x: 0,
      y: Math.ceil(8_229 / size) - 1,
      selection: { c: 0 },
    });
    assert.ok(bottom);
    assert.equal(bottom.height, 8_229 % size || size);
    assert.equal(bottom.data.indexOf(0), -1);
    source.close();
  });

  it("rejects a channel, a tile or an aborted request that the slide cannot serve", async () => {
    const source = await open("synthetic-channels-uint16.ome.tiff");
    const viv = createVivChannelLevels(source);
    const base = viv.levels[0];
    assert.ok(base !== undefined);
    await assert.rejects(base.getTile({ x: 0, y: 0, selection: { c: 3 } }), RangeError);
    await assert.rejects(base.getTile({ x: 4, y: 0, selection: { c: 0 } }), RangeError);
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      base.getTile({ x: 0, y: 0, selection: { c: 0 }, signal: controller.signal }),
      (error: unknown) => error === vivSignalAborted,
    );
    assert.equal(viv.pending(), 0);
    source.close();
  });

  it("refuses an RGB slide and keeps the RGB levels for it, and the reverse", async () => {
    const rgb = await open("synthetic-zlib.ome.tiff");
    assert.throws(() => createVivChannelLevels(rgb), UnsupportedVivSourceError);
    const channels = await open("synthetic-channels-uint16.ome.tiff");
    assert.throws(() => createVivLevels(channels), UnsupportedVivSourceError);
    assert.throws(() => vivChannelDtype({ dtype: "float32" }), UnsupportedVivSourceError);
    rgb.close();
    channels.close();
  });

  it("builds Viv layer props from the channel colours and the sample range", async () => {
    const source = await open("synthetic-channels-uint16.ome.tiff");
    const viv = createVivChannelLevels(source);
    const props = vivChannelLayerProps(viv, [{ contrast: [1000, 70_000] }, { visible: false }]);
    assert.deepEqual(props.selections, [
      { c: 0, z: 0, t: 0 },
      { c: 1, z: 0, t: 0 },
      { c: 2, z: 0, t: 0 },
    ]);
    assert.deepEqual(props.contrastLimits, [
      [1000, 65_535],
      [0, 65_535],
      [0, 65_535],
    ]);
    assert.deepEqual(props.colors, [
      [0, 0, 255],
      [0, 255, 0],
      [255, 0, 0],
    ]);
    assert.deepEqual(props.channelsVisible, [true, false, true]);
    assert.equal(props.dtype, "Uint16");
    source.close();
  });

  it("reads a channel region for the decode workers and keys it by channel", async () => {
    const source = await open("synthetic-channels-uint16.ome.tiff");
    const region = {
      backing: 0,
      residual: 1,
      window: [256, 256, 512, 512] as const,
      width: 256,
      height: 256,
    };
    const raster = present(await source.getRaster({ level: 0, window: region.window }));
    const tile = await readVivChannelRegion(source, { ...region, channel: 1 });
    assert.ok(tile.data instanceof Uint16Array);
    assert.deepEqual([...tile.data], [...(raster.planes[1] ?? [])]);
    assert.notEqual(regionKey({ ...region, channel: 0 }), regionKey({ ...region, channel: 1 }));
    await assert.rejects(readVivChannelRegion(source, { ...region, channel: 3 }), RangeError);
    source.close();
  });

  it("feeds the route reader when one is given", async () => {
    const source = await open("synthetic-channels-uint8.ome.tiff");
    const seen: number[] = [];
    const viv = createVivChannelLevels(source, {
      read: (region) => {
        seen.push(region.channel);
        return readVivChannelRegion(source, region);
      },
    });
    await viv.levels[0]?.getTile({ x: 0, y: 0, selection: { c: 2 } });
    assert.deepEqual(seen, [2]);
    source.close();
  });

  it("lists a tile whose read failed and drops it after a retry that works", async () => {
    const source = await open("synthetic-channels-uint8.ome.tiff");
    let failing = true;
    const viv = createVivChannelLevels(source, {
      read: (region) =>
        failing
          ? Promise.reject(new Error("503 from the tile store"))
          : readVivChannelRegion(source, region),
    });
    assert.deepEqual(viv.failures(), []);
    await assert.rejects(levelOf(viv, 1).getTile({ x: 1, y: 0, selection: { c: 0 } }), /503/);
    assert.deepEqual(viv.failures(), [
      { key: "1/1/0", level: 1, x: 1, y: 0, left: 512, top: 0, width: 512, height: 512 },
    ]);
    failing = false;
    await levelOf(viv, 1).getTile({ x: 1, y: 0, selection: { c: 0 } });
    assert.deepEqual(viv.failures(), []);
    source.close();
  });

  it("keeps a tile listed until every channel that failed has been read", async () => {
    const source = await open("synthetic-channels-uint8.ome.tiff");
    const broken = new Set([1, 2]);
    const viv = createVivChannelLevels(source, {
      read: (region) =>
        broken.has(region.channel)
          ? Promise.reject(new Error(`channel ${region.channel} failed`))
          : readVivChannelRegion(source, region),
    });
    const tile = (c: number) => levelOf(viv, 0).getTile({ x: 0, y: 0, selection: { c } });
    await assert.rejects(tile(1));
    await assert.rejects(tile(2));
    await tile(0);
    assert.deepEqual(
      viv.failures().map((failure) => failure.key),
      ["0/0/0"],
    );
    broken.delete(1);
    await tile(1);
    assert.equal(viv.failures().length, 1);
    broken.delete(2);
    await tile(2);
    assert.deepEqual(viv.failures(), []);
    source.close();
  });

  it("forgets a failed tile when it is cleared for a retry", async () => {
    const source = await open("synthetic-channels-uint8.ome.tiff");
    const viv = createVivChannelLevels(source, {
      read: () => Promise.reject(new Error("dropped connection")),
    });
    await assert.rejects(levelOf(viv, 0).getTile({ x: 0, y: 0, selection: { c: 0 } }));
    viv.clearFailure("0/0/0");
    assert.deepEqual(viv.failures(), []);
    source.close();
  });

  it("answers a disposed decode pool and an aborted read with Viv's abort sentinel", async () => {
    const source = await open("synthetic-channels-uint8.ome.tiff");
    const viv = createVivChannelLevels(source, {
      read: () => Promise.reject(new DecodePoolDisposedError()),
    });
    await assert.rejects(
      levelOf(viv, 0).getTile({ x: 0, y: 0, selection: { c: 0 } }),
      (error: unknown) => error === vivSignalAborted,
    );
    assert.deepEqual(viv.failures(), []);
    source.close();
  });

  it("reports how long its reads have been waiting", async () => {
    const source = await open("synthetic-channels-uint8.ome.tiff");
    let clock = 1000;
    let answer: (() => void) | undefined;
    const viv = createVivChannelLevels(source, {
      now: () => clock,
      read: async (region) => {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        return readVivChannelRegion(source, region);
      },
    });
    assert.deepEqual(viv.loadState(), { pending: 0, waitingMs: 0, answerMs: null });
    const tile = levelOf(viv, 0).getTile({ x: 0, y: 0, selection: { c: 0 } });
    clock = 4000;
    assert.deepEqual(viv.loadState(), { pending: 1, waitingMs: 3000, answerMs: 3000 });
    answer?.();
    await tile;
    assert.equal(viv.loadState().pending, 0);
    assert.equal(viv.pending(), 0);
    source.close();
  });
});

it("a slide with up to 10 channels loads them all and one with more only the shown ones", () => {
  assert.deepEqual(channelSlots([], [true, false, true]), [0, 1, 2]);
  const many = (...shown: number[]) => Array.from({ length: 22 }, (_, c) => shown.includes(c));
  assert.deepEqual(channelSlots([], many(0, 1, 2, 3)), [0, 1, 2, 3]);
  assert.deepEqual(channelSlots([0, 1, 2, 3], many(0, 2, 3, 15)), [0, 1, 2, 3, 15]);
  const full = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  assert.deepEqual(
    channelSlots(full, many(0, 1, 2, 4, 5, 6, 7, 8, 9, 20)),
    [0, 1, 2, 20, 4, 5, 6, 7, 8, 9],
  );
  assert.deepEqual(channelSlots(full, many(...full, 20)), full);
  assert.deepEqual(channelSlots([], many()), [0]);
});

it("reads only the pages of the asked stain", async () => {
  const source = await open("synthetic-stains-12.ome.tiff");
  const read = (channels: number[]) =>
    source.getRaster({ level: 0, window: [80, 300, 112, 332], channels }) as Promise<Raster>;
  const { planes } = await read([4]);
  assert.deepEqual(
    planes.map(({ length }) => length),
    Array.from({ length: 12 }, (_, channel) => (channel === 4 ? 32 * 32 : 0)),
  );
  assert.equal(planes[4]?.[0], 9000);
  const viv = createVivChannelLevels(source);
  const tile = await levelOf(viv, 0).getTile({ x: 0, y: 0, selection: { c: 1 } });
  assert.ok(tile.data.length > 0);
});
