import {
  classColors,
  createHeatmapOverlay,
  createLabelOverlay,
  createPinOverlay,
  createRasterOverlay,
  createVectorOverlay,
  defaultDrawSettings,
  drawObjectOverlays,
  type HeatmapLook,
  type LabelAnchor,
  type LabelPlacement,
  type OutlineMode,
  type OverlayDescription,
  type OverlayKind,
  outlineModeOverlays,
  pathBatchFromLines,
  placeLabels,
  pointBatchFromPoints,
  polygonBatchFromRings,
  type Rgba,
  type ShapePart,
  type TypedOutline,
  white,
} from "@parfocal/viewer-engine";

export interface OverlayGeometry {
  readonly centre: { readonly x: number; readonly y: number };
  readonly slidePerScreen: number;
  readonly viewport: { readonly width: number; readonly height: number };
}

type Offset = readonly [dx: number, dy: number];

const { tumor, stroma, immune, other } = classColors;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function project(geometry: OverlayGeometry, offsets: readonly Offset[]): number[] {
  return offsets.flatMap(([dx, dy]) => [
    geometry.centre.x + dx * geometry.slidePerScreen,
    geometry.centre.y + dy * geometry.slidePerScreen,
  ]);
}

function blob(
  geometry: OverlayGeometry,
  centre: Offset,
  radius: number,
  sides: number,
  seed: number,
) {
  const random = seeded(seed);
  const ring: Offset[] = [];
  for (let side = 0; side < sides; side++) {
    const angle = (side / sides) * Math.PI * 2;
    const reach = radius * (0.75 + 0.5 * random());
    ring.push([centre[0] + Math.cos(angle) * reach, centre[1] + Math.sin(angle) * reach]);
  }
  return project(geometry, ring);
}

function rasterArea(geometry: OverlayGeometry) {
  const { centre, slidePerScreen, viewport } = geometry;
  return {
    x: centre.x - (viewport.width / 2) * slidePerScreen,
    y: centre.y - (viewport.height / 2) * slidePerScreen,
    width: viewport.width * slidePerScreen,
    height: viewport.height * slidePerScreen,
  };
}

function coverage(geometry: OverlayGeometry): OverlayDescription {
  const width = 16;
  const height = 12;
  const rgba = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      if (column >= 4 && row < 9) continue;
      rgba.set([52, 211, 153, 120], (row * width + column) * 4);
    }
  }
  return createRasterOverlay({
    id: "coverage",
    kind: "coverage",
    raster: { width, height, rgba, area: rasterArea(geometry) },
  });
}

export const heatmapSource = { model: "CAMELYON tumor model", version: "v1.0" } as const;

function heatmap(geometry: OverlayGeometry, look: Partial<HeatmapLook> = {}): OverlayDescription {
  const width = 40;
  const height = 30;
  const values = new Float32Array(width * height);
  const peaks = [
    { column: 0.7, row: 0.3, spreadX: 0.22, spreadY: 0.3, height: 0.98 },
    { column: 0.25, row: 0.65, spreadX: 0.18, spreadY: 0.22, height: 0.5 },
  ];
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      let value = 0.03;
      for (const peak of peaks) {
        const dx = (column - width * peak.column) / (width * peak.spreadX);
        const dy = (row - height * peak.row) / (height * peak.spreadY);
        value = Math.max(value, peak.height * Math.exp(-(dx * dx + dy * dy)));
      }
      values[row * width + column] = value;
    }
  }
  return createHeatmapOverlay({
    id: "heatmap",
    grid: { width, height, values, area: rasterArea(geometry) },
    source: heatmapSource,
    ...look,
  });
}

function nuclei(geometry: OverlayGeometry): OverlayDescription {
  const random = seeded(2_026_102_5);
  const classes: readonly Rgba[] = [tumor, stroma, immune, other];
  const rings: { ring: number[]; color: Rgba }[] = [];
  for (let row = 0; row < 5; row++) {
    for (let column = 0; column < 7; column++) {
      const centre: Offset = [-180 + column * 26 + random() * 8, -110 + row * 30 + random() * 8];
      rings.push({
        ring: blob(geometry, centre, 8, 9, 100 + row * 7 + column),
        color: classes[(row + column) % classes.length] ?? tumor,
      });
    }
  }
  const dots = Array.from({ length: 36 }, (_, index) => ({
    x: geometry.centre.x + (20 + (index % 9) * 17 + random() * 6) * geometry.slidePerScreen,
    y:
      geometry.centre.y +
      (40 + Math.floor(index / 9) * 22 + random() * 6) * geometry.slidePerScreen,
    color: classes[index % classes.length] ?? tumor,
  }));
  return createVectorOverlay({
    id: "nuclei",
    kind: "nuclei",
    shapes: { polygons: polygonBatchFromRings(rings), points: pointBatchFromPoints(dots) },
  });
}

function aiProposals(geometry: OverlayGeometry): OverlayDescription {
  const concave: Offset[] = [
    [-120, -60],
    [-40, -90],
    [30, -50],
    [-10, -10],
    [50, 20],
    [-30, 60],
    [-110, 30],
  ];
  return createVectorOverlay({
    id: "ai-proposals",
    kind: "ai-proposals",
    shapes: {
      polygons: polygonBatchFromRings([
        { ring: project(geometry, concave), color: immune },
        { ring: blob(geometry, [110, -70], 34, 11, 7), color: immune },
      ]),
    },
  });
}

function humanAnnotations(geometry: OverlayGeometry): OverlayDescription {
  const lShape: Offset[] = [
    [-90, -30],
    [10, -30],
    [10, 20],
    [-30, 20],
    [-30, 90],
    [-90, 90],
  ];
  const freehand: Offset[] = [
    [40, -110],
    [70, -80],
    [100, -95],
    [130, -50],
    [160, -60],
  ];
  return createVectorOverlay({
    id: "human-annotations",
    kind: "human-annotations",
    shapes: {
      polygons: polygonBatchFromRings([{ ring: project(geometry, lShape), color: tumor }]),
      paths: pathBatchFromLines([{ line: project(geometry, freehand), color: other }]),
      points: pointBatchFromPoints([
        {
          x: geometry.centre.x + 70 * geometry.slidePerScreen,
          y: geometry.centre.y + 70 * geometry.slidePerScreen,
          color: stroma,
        },
        {
          x: geometry.centre.x + 100 * geometry.slidePerScreen,
          y: geometry.centre.y + 95 * geometry.slidePerScreen,
          color: tumor,
        },
      ]),
    },
  });
}

function measurements(geometry: OverlayGeometry): OverlayDescription {
  const ruler: Offset[] = [
    [-150, 110],
    [-20, 80],
  ];
  const second: Offset[] = [
    [60, -20],
    [170, 20],
  ];
  const area: Offset[] = [
    [80, 60],
    [150, 50],
    [170, 110],
    [100, 125],
  ];
  const ends = [...ruler, ...second].map(([dx, dy]) => ({
    x: geometry.centre.x + dx * geometry.slidePerScreen,
    y: geometry.centre.y + dy * geometry.slidePerScreen,
    color: white,
  }));
  return createVectorOverlay({
    id: "measurements",
    kind: "measurements",
    shapes: {
      polygons: polygonBatchFromRings([{ ring: project(geometry, area), color: white }]),
      paths: pathBatchFromLines([
        { line: project(geometry, ruler), color: white },
        { line: project(geometry, second), color: white },
      ]),
      points: pointBatchFromPoints(ends),
    },
  });
}

function commentPins(geometry: OverlayGeometry): OverlayDescription {
  const spots: readonly [number, number, number][] = [
    [-150, -90, 0],
    [-20, 80, 1],
    [60, -20, 0],
    [130, 40, 1],
    [-60, 30, 0],
  ];
  const positions = new Float32Array(spots.length * 2);
  const resolved = new Uint8Array(spots.length);
  spots.forEach(([dx, dy, done], index) => {
    positions[index * 2] = geometry.centre.x + dx * geometry.slidePerScreen;
    positions[index * 2 + 1] = geometry.centre.y + dy * geometry.slidePerScreen;
    resolved[index] = done;
  });
  return createPinOverlay({
    id: "comment-pins",
    pins: { count: spots.length, positions, resolved },
  });
}

const labelSpots: readonly (readonly [id: string, dx: number, dy: number, color: Rgba])[] = [
  ["T1", -55, -15, immune],
  ["T2", 110, -70, immune],
  ["T3", -150, -90, tumor],
  ["T4", 160, 100, tumor],
  ["R1", -60, 30, tumor],
  ["M1", -85, 95, white],
  ["M2", 115, 0, white],
  ["Z1", 100, 60, other],
  ["C101", 72, -18, stroma],
  ["C102", 80, -12, stroma],
  ["C103", 88, -20, stroma],
  ["C104", 76, -6, stroma],
  ["C105", 66, -10, stroma],
  ["C3021", 8, 4, immune],
];

export function labelAnchors(geometry: OverlayGeometry): LabelAnchor[] {
  return labelSpots.map(([id, dx, dy, color]) => ({
    id,
    text: id,
    x: geometry.centre.x + dx * geometry.slidePerScreen,
    y: geometry.centre.y + dy * geometry.slidePerScreen,
    color,
  }));
}

export function labelOrigin(geometry: OverlayGeometry) {
  return {
    x: geometry.centre.x - (geometry.viewport.width / 2) * geometry.slidePerScreen,
    y: geometry.centre.y - (geometry.viewport.height / 2) * geometry.slidePerScreen,
  };
}

export function idLabelPlacement(geometry: OverlayGeometry): LabelPlacement {
  const origin = labelOrigin(geometry);
  return placeLabels(labelAnchors(geometry), {
    slidePerScreen: geometry.slidePerScreen,
    view: {
      ...origin,
      width: geometry.viewport.width * geometry.slidePerScreen,
      height: geometry.viewport.height * geometry.slidePerScreen,
    },
  });
}

function idLabels(geometry: OverlayGeometry): OverlayDescription {
  return createLabelOverlay({ id: "id-labels", placed: idLabelPlacement(geometry).placed });
}

const builders: Readonly<
  Record<
    OverlayKind,
    (geometry: OverlayGeometry, look?: Partial<HeatmapLook>) => OverlayDescription
  >
> = {
  coverage,
  heatmap,
  nuclei,
  "ai-proposals": aiProposals,
  "human-annotations": humanAnnotations,
  measurements,
  "id-labels": idLabels,
  "comment-pins": commentPins,
};

export function overlayFixture(
  kind: OverlayKind,
  geometry: OverlayGeometry,
  heatmapLook?: Partial<HeatmapLook>,
): OverlayDescription {
  return builders[kind](geometry, heatmapLook);
}

export function wholeShapesFixture(geometry: OverlayGeometry): OverlayDescription[] {
  const shape = (centre: Offset, radius: number, sides: number, seed: number) =>
    blob(geometry, centre, radius, sides, seed);
  const ring = { ring: shape([-100, -10], 80, 24, 11), holes: [shape([-100, -10], 38, 13, 12)] };
  const far = { ring: shape([70, -80], 50, 17, 13), holes: [shape([70, -80], 20, 9, 14)] };
  const near = { ring: shape([145, -20], 28, 11, 15) };
  const doubtful = {
    ring: shape([75, 75], 55, 11, 16),
    holes: [shape([55, 75], 14, 5, 17), shape([98, 78], 12, 5, 18)],
  };
  const region = (id: string, parts: readonly ShapePart[], score: number) => ({
    id,
    kind: "region" as const,
    ring: parts[0]?.ring ?? [],
    parts,
    className: "tumor" as const,
    score,
  });
  return drawObjectOverlays({
    id: "whole-shapes",
    objects: [
      region("ring", [ring], 0.9),
      { ...region("island", [], 0.9), ring: shape([-100, -10], 14, 9, 19), parts: undefined },
      { ...region("two-parts", [far, near], 0.9), className: "immune" },
      region("doubtful", [doubtful], 0.2),
    ],
    settings: { ...defaultDrawSettings, draw: "fill" },
    current: { id: "two-parts", tint: null },
  }).overlays;
}

const typedClasses = ["tumor", "stroma", "immune", "other"] as const;

const typedProbabilities: readonly (readonly [top: number, second: number])[] = [
  [0.97, 0.02],
  [0.86, 0.1],
  [0.72, 0.2],
  [0.6, 0.55],
  [0.48, 0.3],
  [0.42, 0.38],
  [0.33, 0.3],
];

export function typedOutlines(geometry: OverlayGeometry): TypedOutline[] {
  const outlines: TypedOutline[] = [];
  for (let row = 0; row < typedClasses.length; row++) {
    typedProbabilities.forEach(([top, second], column) => {
      outlines.push({
        ring: blob(
          geometry,
          [-150 + column * 50, -105 + row * 70],
          18,
          11,
          300 + row * 11 + column,
        ),
        className: typedClasses[row] ?? "tumor",
        top,
        second,
      });
    });
  }
  return outlines;
}

export function outlineModeFixture(
  mode: OutlineMode,
  geometry: OverlayGeometry,
): OverlayDescription[] {
  return outlineModeOverlays({
    id: "nuclei",
    mode,
    outlines: typedOutlines(geometry),
    style: { lineWidthPx: 2 },
  });
}
