import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { signedOpenRequest } from "../../src/access/signed-slide.ts";
import { TileAccess } from "../../src/access/tile-access.ts";

const sizes = [
  { ifdOffset: 9_000, width: 4096, height: 2048, downsample: 1 },
  { ifdOffset: 12_000, width: 1024, height: 512, downsample: 4 },
];

const table = {
  reader: "openslide",
  levels: sizes.map((size, index) => ({
    index,
    ...size,
    stored: { width: size.width, height: size.height, tile_width: 2048 },
    page: index,
    subIfd: null,
    ifdBytes: 322,
    valueRanges: [],
    siblings: [],
  })),
  scale: { mpp_x: 0.25, mpp_y: 0.25, objective_power: 40 },
  planes: 1,
  notices: [],
};

const sidecar = {
  version: 1,
  formatId: "hamamatsu-ndpi",
  tileKind: "ndpi-restart",
  levels: sizes.map((size, page) => ({
    ...size,
    page,
    subIfd: null,
    tileOffsetGaps: [700, 0],
    tileByteCounts: [50, 60],
    tileWidth: 2048,
    tileHeight: 8,
    jpegHeader: "/9j/",
    siblings: [],
  })),
};

async function open(original: string, answer: () => Response) {
  const seen: string[] = [];
  const request = await signedOpenRequest({
    access: new TileAccess(() => Promise.resolve({ token: "signed-token", lifetimeSeconds: 600 })),
    basePath: "/tiles/slide-1/",
    original,
    baseUrl: "https://app.test/projects/1",
    fetcher: (input) => {
      seen.push(input.split("/").at(-1) ?? "");
      return Promise.resolve(input.endsWith("/tile-index.json") ? answer() : Response.json(table));
    },
  });
  return { seen, index: request.index };
}

describe("the restart intervals of an NDPI slide", () => {
  test("come from the tile index, so the slide file is not read for them", async () => {
    const { seen, index } = await open("original.ndpi", () => Response.json(sidecar));
    assert.deepEqual(seen.toSorted(), ["levels.json", "tile-index.json"]);
    assert.equal(index?.tileKind, "ndpi-restart");
    assert.deepEqual(index?.levels?.[0]?.tileByteCounts, [50, 60]);
    assert.deepEqual(index?.micronsPerPixel, { x: 0.25, y: 0.25 });
  });

  for (const [name, answer] of [
    ["is missing", () => new Response(null, { status: 404 })],
    ["cannot be read", () => new Response("no json")],
    [
      "describes other levels",
      () => Response.json({ ...sidecar, levels: sidecar.levels.slice(0, 1) }),
    ],
  ] as const) {
    test(`come from the slide file when the tile index ${name}`, async () => {
      const { index } = await open("original.ndpi", answer);
      assert.equal(index?.tileKind, undefined);
      assert.equal(index?.levels?.length, 2);
    });
  }

  test("are not asked for when the slide is not an NDPI", async () => {
    const { seen } = await open("original.svs", () => Response.json(sidecar));
    assert.deepEqual(seen, ["levels.json"]);
  });
});
