import assert from "node:assert/strict";
import { before, test } from "node:test";
import {
  createLabelOverlay,
  createPinOverlay,
  createPolygonBatch,
  createRasterOverlay,
  createVectorOverlay,
  type OverlayDescription,
  pathBatchFromLines,
  pointBatchFromPoints,
  polygonBatchFromRings,
  withOverlayState,
} from "../../src/index.ts";
import { createOverlayLayerBuilder } from "../../src/overlay/deck/overlay-layers.ts";

class FakeImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;

  constructor(data: Uint8ClampedArray, width: number, height: number) {
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

before(() => {
  Object.assign(globalThis, { ImageData: FakeImageData });
});

const red = [255, 0, 0, 255] as const;

const polygons = polygonBatchFromRings([
  { ring: [0, 0, 10, 0, 10, 10, 0, 10], color: red },
  { ring: [20, 20, 30, 20, 25, 30], color: [0, 255, 0, 255] },
]);

function vectors(
  id: string,
  kind: "human-annotations" | "nuclei" | "measurements" = "human-annotations",
) {
  return createVectorOverlay({
    id,
    kind,
    shapes: {
      polygons,
      paths: pathBatchFromLines([{ line: [0, 0, 5, 5], color: red }]),
      points: pointBatchFromPoints([{ x: 1, y: 1, color: red }]),
    },
  });
}

function heat(id: string) {
  return createRasterOverlay({
    id,
    kind: "heatmap",
    raster: {
      width: 2,
      height: 1,
      rgba: new Uint8Array(8),
      area: { x: 100, y: 200, width: 40, height: 20 },
    },
  });
}

function pins(id: string, resolved: number[]) {
  return createPinOverlay({
    id,
    pins: {
      count: resolved.length,
      positions: new Float32Array(resolved.length * 2),
      resolved: new Uint8Array(resolved),
    },
  });
}

function propsOf(layer: unknown): Record<string, unknown> {
  return (layer as { props: Record<string, unknown> }).props;
}

function ids(layers: readonly { id: string }[]): string[] {
  return layers.map((layer) => layer.id);
}

test("a vector layer becomes fills, casings under the outlines, paths and points", () => {
  const builder = createOverlayLayerBuilder();
  const layers = builder.build([vectors("a")]);
  assert.deepEqual(ids(layers), [
    "overlay:a:fills",
    "overlay:a:outline-casings",
    "overlay:a:path-casings",
    "overlay:a:outlines",
    "overlay:a:paths",
    "overlay:a:points",
  ]);
});

test("a layer without fills, such as a measurement, draws no fill layer", () => {
  const builder = createOverlayLayerBuilder();
  assert.deepEqual(ids(builder.build([vectors("m", "measurements")])), [
    "overlay:m:outline-casings",
    "overlay:m:path-casings",
    "overlay:m:outlines",
    "overlay:m:paths",
    "overlay:m:points",
  ]);
});

test("fills hand deck the precomputed triangle indices and skip its own triangulation", () => {
  const builder = createOverlayLayerBuilder();
  const [fills] = builder.build([vectors("a")]);
  const props = propsOf(fills);
  const data = props.data as { attributes: { indices: Uint32Array } };
  assert.equal(data.attributes.indices, polygons.indices);
  assert.equal(props._normalize, false);
});

test("outlines close each ring from the middle of its first edge so every edge draws once", () => {
  const builder = createOverlayLayerBuilder();
  const layers = builder.build([vectors("a")]);
  const outlines = propsOf(layers[3]);
  const data = outlines.data as {
    startIndices: Uint32Array;
    attributes: { getPath: { value: Float32Array } };
  };
  assert.deepEqual([...data.startIndices], [0, 6, 11]);
  const path = data.attributes.getPath.value;
  assert.deepEqual([...path.subarray(0, 2)], [5, 0]);
  assert.deepEqual([...path.subarray(4 * 2, 6 * 2)], [0, 0, 5, 0]);
  assert.deepEqual([...path.subarray(9 * 2, 11 * 2)], [20, 20, 25, 20]);
  assert.equal(outlines._pathType, "loop");
});

test("hiding a layer and changing its opacity reuse every data object", () => {
  const builder = createOverlayLayerBuilder();
  const layer = vectors("a");
  const before = builder.build([layer]);
  const hidden = builder.build([withOverlayState(layer, { visible: false })]);
  const faded = builder.build([withOverlayState(layer, { opacity: 0.25 })]);
  assert.deepEqual(ids(hidden), ids(before));
  before.forEach((built, index) => {
    assert.equal(propsOf(hidden[index]).data, propsOf(built).data);
    assert.equal(propsOf(faded[index]).data, propsOf(built).data);
    assert.equal(propsOf(hidden[index]).visible, false);
    assert.equal(propsOf(built).visible, true);
  });
  assert.equal(propsOf(faded[3]).opacity, 0.25);
  assert.equal(propsOf(faded[0]).opacity, 0.25 * layer.style.fillOpacity);
});

test("invalidating a layer gives deck new ids and new data", () => {
  const builder = createOverlayLayerBuilder();
  const layer = vectors("a");
  const first = builder.build([layer]);
  builder.invalidate("a");
  const second = builder.build([layer]);
  assert.notDeepEqual(ids(second), ids(first));
  first.forEach((built, index) => {
    assert.notEqual(propsOf(second[index]).data, propsOf(built).data);
  });
  const third = builder.build([layer]);
  assert.deepEqual(ids(third), ids(second));
  assert.equal(propsOf(third[0]).data, propsOf(second[0]).data);
});

test("replacing the geometry of a layer rebuilds its data", () => {
  const builder = createOverlayLayerBuilder();
  const first = builder.build([vectors("a")]);
  const second = builder.build([vectors("a")]);
  assert.notEqual(propsOf(second[3]).data, propsOf(first[3]).data);
});

test("a layer that leaves the list takes its layers and cache with it", () => {
  const builder = createOverlayLayerBuilder();
  const layer = vectors("a");
  const first = builder.build([layer, heat("h")]);
  assert.ok(ids(first).includes("overlay:h:raster"));
  const without = builder.build([layer]);
  assert.ok(!ids(without).includes("overlay:h:raster"));
  const again = builder.build([layer, heat("h")]);
  assert.ok(ids(again).includes("overlay:h:raster"));
  assert.equal(propsOf(builder.build([layer])[0]).data, propsOf(first[0]).data);
});

test("layers come out in the order they were given, so the engine's sort decides the stack", () => {
  const builder = createOverlayLayerBuilder();
  const stack: OverlayDescription[] = [heat("h"), vectors("a", "nuclei"), pins("p", [0])];
  const layers = builder.build(stack);
  assert.deepEqual(ids(layers), [
    "overlay:h:raster",
    "overlay:a:fills",
    "overlay:a:outline-casings",
    "overlay:a:path-casings",
    "overlay:a:outlines",
    "overlay:a:paths",
    "overlay:a:points",
    "overlay:p:open",
  ]);
});

test("entries that are not typed overlays are skipped", () => {
  const builder = createOverlayLayerBuilder();
  assert.deepEqual(builder.build([{ id: "bare", order: 1 }]), []);
});

test("a heatmap sits in its slide area with the bottom edge at the larger y", () => {
  const builder = createOverlayLayerBuilder();
  const [layer] = builder.build([heat("h")]);
  const props = propsOf(layer);
  assert.deepEqual(props.bounds, [100, 220, 140, 200]);
  assert.deepEqual(props.textureParameters, {
    minFilter: "linear",
    magFilter: "linear",
    mipmapFilter: "none",
  });
});

test("pins split into an open and a resolved layer, and an empty state draws nothing", () => {
  const builder = createOverlayLayerBuilder();
  assert.deepEqual(ids(builder.build([pins("p", [0, 1, 0])])), [
    "overlay:p:open",
    "overlay:p:resolved",
  ]);
  assert.deepEqual(ids(builder.build([pins("p", [1, 1])])), ["overlay:p:resolved"]);
  assert.deepEqual(ids(builder.build([pins("p", [])])), []);
  const open = propsOf(builder.build([pins("q", [0, 1, 0])])[0]);
  assert.equal((open.data as { length: number }).length, 2);
});

test("no layer can be picked", () => {
  const builder = createOverlayLayerBuilder();
  const layers = builder.build([vectors("a"), heat("h"), pins("p", [0, 1])]);
  for (const layer of layers) assert.equal(propsOf(layer).pickable, false);
});

test("a label overlay becomes one text layer that offsets each label by its placement and padding", () => {
  const builder = createOverlayLayerBuilder();
  const overlay = createLabelOverlay({
    id: "id-labels",
    placed: [
      {
        id: "T1",
        text: "T1",
        x: 10,
        y: 20,
        offsetX: 8,
        offsetY: -30,
        widthPx: 30,
        heightPx: 18,
        color: [255, 0, 0, 255],
      },
    ],
  });
  const layers = builder.build([overlay]);
  assert.deepEqual(ids(layers), ["overlay:id-labels:text"]);
  const props = propsOf(layers[0]);
  const entries = props.data as { text: string; position: number[]; offset: number[] }[];
  assert.equal(entries[0]?.text, "T1");
  assert.deepEqual(entries[0]?.position, [10, 20]);
  assert.deepEqual(entries[0]?.offset, [14, -27]);
  const hidden = builder.build([withOverlayState(overlay, { visible: false })]);
  assert.equal(propsOf(hidden[0]).visible, false);
  assert.equal(propsOf(hidden[0]).data, props.data);
});

test("a label overlay with nothing placed draws no layer", () => {
  const builder = createOverlayLayerBuilder();
  assert.deepEqual(builder.build([createLabelOverlay({ id: "id-labels", placed: [] })]), []);
});

function nuclei(count: number, largeSide = 0) {
  const total = count + (largeSide > 0 ? 1 : 0);
  const positions = new Float32Array(total * 8);
  const starts = new Uint32Array(total + 1);
  const colors = new Uint8Array(total * 4).fill(255);
  for (let shape = 0; shape < total; shape++) {
    const side = shape < count ? 6 : largeSide;
    const x = (shape % 40) * 20;
    const y = Math.floor(shape / 40) * 20;
    positions.set([x, y, x + side, y, x + side, y + side, x, y + side], shape * 8);
    starts[shape + 1] = (shape + 1) * 4;
  }
  return createVectorOverlay({
    id: "n",
    kind: "nuclei",
    shapes: { polygons: createPolygonBatch({ positions, starts, colors }) },
  });
}

const nucleusPx = (sizePx: number): number => sizePx / Math.hypot(6, 6);

const detailedIds = ["overlay:n:fills", "overlay:n:outline-casings", "overlay:n:outlines"];

function visibleIds(layers: readonly { id: string }[]): string[] {
  return ids(layers.filter((layer) => propsOf(layer).visible !== false));
}

test("many nuclei draw as before without a camera and from 7 px", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(600, 400);
  assert.deepEqual(ids(builder.build([layer])), detailedIds);
  assert.deepEqual(ids(builder.build([layer], nucleusPx(7.5))), detailedIds);
  assert.deepEqual(visibleIds(builder.build([layer], nucleusPx(7.5))), detailedIds);
});

test("under 500 nuclei never change with the camera", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(499);
  assert.deepEqual(visibleIds(builder.build([layer], nucleusPx(0.5))), detailedIds);
  assert.equal(builder.lodKey([layer], nucleusPx(0.5)), builder.lodKey([layer], nucleusPx(50)));
});

test("between 2 and 7 px nuclei are dots and their fills and outlines are hidden", () => {
  const builder = createOverlayLayerBuilder();
  const layers = builder.build([nuclei(600)], nucleusPx(5));
  assert.deepEqual(visibleIds(layers), ["overlay:n:dots"]);
  assert.deepEqual(ids(layers), ["overlay:n:dots", ...detailedIds]);
  const dots = propsOf(layers[0]);
  assert.equal(dots.getRadius, 1.5);
  assert.equal(dots.radiusUnits, "pixels");
  assert.equal((dots.data as { length: number }).length, 600);
});

test("while moving, nuclei that would draw outlines draw as dots and come back at rest", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(600, 400);
  const large = [
    "overlay:n:large-fills",
    "overlay:n:large-outline-casings",
    "overlay:n:large-outlines",
  ];
  const moving = builder.build([layer], nucleusPx(9), undefined, true);
  assert.deepEqual(visibleIds(moving), ["overlay:n:dots", ...large]);
  assert.equal(propsOf(moving[0]).getRadius, 2.2);
  assert.notEqual(
    builder.lodKey([layer], nucleusPx(9), undefined, true),
    builder.lodKey([layer], nucleusPx(9)),
  );
  assert.deepEqual(visibleIds(builder.build([layer], nucleusPx(9))), detailedIds);
  assert.deepEqual(visibleIds(builder.build([nuclei(499)], nucleusPx(9), undefined, true)), [
    ...detailedIds,
  ]);
});

test("under 2 px nuclei are one density texture", () => {
  const builder = createOverlayLayerBuilder();
  const layers = builder.build([nuclei(600)], nucleusPx(1));
  assert.deepEqual(visibleIds(layers), ["overlay:n:density"]);
  const image = propsOf(layers[0]).image as { width: number; height: number };
  assert.ok(image.width > 2 && image.height > 2);
});

test("a large shape among the nuclei keeps its fill and outline in every tier", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(600, 400);
  const large = [
    "overlay:n:large-fills",
    "overlay:n:large-outline-casings",
    "overlay:n:large-outlines",
  ];
  assert.deepEqual(visibleIds(builder.build([layer], nucleusPx(5))), ["overlay:n:dots", ...large]);
  assert.deepEqual(visibleIds(builder.build([layer], nucleusPx(1))), [
    "overlay:n:density",
    ...large,
  ]);
});

test("changing the tier reuses the data of every layer that stays", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(600);
  const detailed = builder.build([layer], nucleusPx(9));
  const dotted = builder.build([layer], nucleusPx(5));
  const smaller = builder.build([layer], nucleusPx(3));
  assert.equal(propsOf(dotted[1]).data, propsOf(detailed[0]).data);
  assert.equal(propsOf(dotted[0]).data, propsOf(smaller[0]).data);
  assert.notEqual(builder.lodKey([layer], nucleusPx(5)), builder.lodKey([layer], nucleusPx(9)));
});

const nearIds = [
  "overlay:n:near-fills",
  "overlay:n:near-outline-casings",
  "overlay:n:near-outlines",
];

function lengthOf(layer: unknown): number {
  return (propsOf(layer).data as { length: number }).length;
}

test("with a view, detail zoom draws only the nuclei of the cull window", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(4000);
  const layers = builder.build([layer], nucleusPx(9), [300, 900, 420, 1000]);
  assert.deepEqual(visibleIds(layers), nearIds);
  const drawn = lengthOf(layers[0]);
  assert.ok(drawn > 0 && drawn < 4000 / 2);
  for (const near of layers) assert.equal(lengthOf(near), drawn);
});

test("the window holds every nucleus that reaches into the view", () => {
  const builder = createOverlayLayerBuilder();
  const view = [300, 900, 420, 1000] as const;
  const fills = propsOf(builder.build([nuclei(4000)], nucleusPx(9), view)[0]).data as {
    attributes: { getPolygon: { value: Float32Array } };
  };
  const drawn = new Set<string>();
  const positions = fills.attributes.getPolygon.value;
  for (let at = 0; at < positions.length; at += 8) {
    drawn.add(`${positions[at]},${positions[at + 1]}`);
  }
  for (let shape = 0; shape < 4000; shape++) {
    const x = (shape % 40) * 20;
    const y = Math.floor(shape / 40) * 20;
    const reaches = x + 6 >= view[0] && x <= view[2] && y + 6 >= view[1] && y <= view[3];
    if (reaches) assert.ok(drawn.has(`${x},${y}`), `${x},${y}`);
  }
});

test("a pan inside the window keeps the key and every data object, leaving it changes both", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(4000);
  const zoom = nucleusPx(9);
  const first = builder.build([layer], zoom, [300, 900, 420, 1000]);
  const key = builder.lodKey([layer], zoom, [300, 900, 420, 1000]);
  const near = builder.build([layer], zoom, [320, 930, 440, 1030]);
  assert.equal(builder.lodKey([layer], zoom, [320, 930, 440, 1030]), key);
  first.forEach((before, index) => {
    assert.equal(propsOf(near[index]).data, propsOf(before).data);
  });
  assert.notEqual(builder.lodKey([layer], zoom, [300, 1700, 420, 1800]), key);
  const far = builder.build([layer], zoom, [300, 1700, 420, 1800]);
  assert.notEqual(propsOf(far[0]).data, propsOf(first[0]).data);
  assert.deepEqual(visibleIds(far), nearIds);
});

test("zooming in on a wide window makes a smaller one", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(4000);
  const wide = lengthOf(builder.build([layer], nucleusPx(9), [0, 0, 780, 1980])[0]);
  assert.equal(wide, 4000);
  const close = lengthOf(builder.build([layer], nucleusPx(30), [380, 980, 400, 1000])[0]);
  assert.ok(close < wide / 2);
});

test("dots are culled to the window and the density tier is not", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(4000);
  const view = [300, 900, 420, 1000] as const;
  const dotted = builder.build([layer], nucleusPx(5), view);
  assert.deepEqual(visibleIds(dotted), ["overlay:n:dots"]);
  assert.ok(lengthOf(dotted[0]) > 0 && lengthOf(dotted[0]) < 2000);
  assert.deepEqual(visibleIds(builder.build([layer], nucleusPx(1), view)), ["overlay:n:density"]);
  assert.equal(
    builder.lodKey([layer], nucleusPx(1), view),
    builder.lodKey([layer], nucleusPx(1), [0, 0, 50, 50]),
  );
});

test("a large shape is drawn whole wherever the view is", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(4000, 400);
  const layers = builder.build([layer], nucleusPx(9), [300, 100, 420, 200]);
  const large = layers.filter((entry) => entry.id.includes(":large-"));
  assert.equal(large.length, 3);
  for (const entry of large) {
    assert.equal(lengthOf(entry), 1);
    assert.notEqual(propsOf(entry).visible, false);
  }
  assert.deepEqual(
    ids(layers).map((id) => id.split(":")[2]),
    [
      "near-fills",
      "large-fills",
      "near-outline-casings",
      "large-outline-casings",
      "near-outlines",
      "large-outlines",
    ],
  );
});

test("a view off the layer draws no nuclei and coming back draws them again", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(4000);
  assert.deepEqual(visibleIds(builder.build([layer], nucleusPx(9), [9000, 9000, 9100, 9100])), []);
  assert.deepEqual(
    visibleIds(builder.build([layer], nucleusPx(9), [300, 900, 420, 1000])),
    nearIds,
  );
});

test("under 500 nuclei a view changes nothing", () => {
  const builder = createOverlayLayerBuilder();
  const layer = nuclei(499);
  assert.deepEqual(ids(builder.build([layer], nucleusPx(9), [0, 0, 50, 50])), detailedIds);
  assert.equal(
    builder.lodKey([layer], nucleusPx(9), [0, 0, 50, 50]),
    builder.lodKey([layer], nucleusPx(9), [200, 200, 250, 250]),
  );
});

test("the parts of one cell set change detail together, however few cells a part holds", () => {
  const builder = createOverlayLayerBuilder();
  const detail = { count: 1100, size: Math.hypot(6, 6) };
  const part = (id: string, count: number) => {
    const overlay = nuclei(count);
    return { ...overlay, id, shapes: { ...overlay.shapes, detail } };
  };
  const parts = [part("many", 1000), part("few", 100)];
  assert.deepEqual(visibleIds(builder.build(parts, nucleusPx(5))), [
    "overlay:many:dots",
    "overlay:few:dots",
  ]);
  assert.deepEqual(
    visibleIds(builder.build(parts, nucleusPx(8))).filter((id) => id.endsWith(":outlines")),
    ["overlay:many:outlines", "overlay:few:outlines"],
  );
});
