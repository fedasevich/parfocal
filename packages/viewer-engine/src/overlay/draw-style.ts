import {
  type PolygonInput,
  pointBatchFromPoints,
  polygonBatchFromRings,
  pushShape,
  type WholeShape,
} from "./batches.ts";
import {
  belowCutoffAlpha,
  belowCutoffDash,
  filledAlpha,
  scoreRampHigh,
  scoreRampLow,
} from "./draw-constants.ts";
import { type ConfidenceBand, confidenceBand } from "./outline-modes.ts";
import { type ClassName, classColors, nearBlack, white } from "./outline-style.ts";
import { createVectorOverlay, withOverlayState } from "./overlay.ts";
import type {
  DetailSize,
  Rgba,
  ShapeData,
  VectorKind,
  VectorOverlay,
  VectorStyle,
} from "./types.ts";

export const drawModes = ["outline", "fill", "dots"] as const;

export type DrawMode = (typeof drawModes)[number];

export const drawWidths = [1, 2, 3] as const;

export type DrawWidth = (typeof drawWidths)[number];

export const colourModes = ["class", "score", "decision"] as const;

export type ColourMode = (typeof colourModes)[number];

export type DecisionName = "agree" | "disagree" | "unsure" | "answered";

export { belowCutoffAlpha, belowCutoffDash, filledAlpha };

export const minDrawOpacity = 0;

export const maxDrawOpacity = 100;

export const decisionColours: Readonly<Record<DecisionName | "open", Rgba>> = {
  agree: [74, 222, 128, 255],
  disagree: [248, 113, 113, 255],
  unsure: [251, 191, 36, 255],
  answered: [225, 225, 225, 255],
  open: [190, 190, 190, 255],
};

export const confidenceTints: Readonly<Record<ConfidenceBand, Rgba>> = {
  confident: [74, 222, 128, 255],
  likely: [163, 230, 53, 255],
  unsure: [251, 191, 36, 255],
  doubtful: [248, 113, 113, 255],
};

const scoreLow: Rgba = [...scoreRampLow, 255];

const scoreHigh: Rgba = [...scoreRampHigh, 255];

export interface DrawnObject extends WholeShape {
  readonly id: string;
  readonly kind: "cell" | "region";
  readonly className: ClassName;
  readonly classColour?: Rgba;
  readonly score: number;
  readonly decision?: DecisionName | null;
}

export interface DrawSettings {
  readonly draw: DrawMode;
  readonly widthPx: DrawWidth;
  readonly opacity: number;
  readonly colourBy: ColourMode;
  readonly cutoff: number;
  readonly hiddenClasses?: ReadonlySet<ClassName>;
}

export interface CurrentObject {
  readonly id: string;
  readonly tint: Rgba | null;
}

export interface DrawOptions {
  readonly id: string;
  readonly objects: readonly DrawnObject[];
  readonly settings: DrawSettings;
  readonly current?: CurrentObject | null;
  readonly kind?: VectorKind;
  readonly detail?: DetailSize;
}

export interface ShownAlpha {
  readonly part: string;
  readonly outline: number;
  readonly fill: number;
  readonly dot: number | null;
}

export interface DrawnOverlays {
  readonly overlays: VectorOverlay[];
  readonly shown: readonly ShownAlpha[];
  readonly scope: readonly string[];
  readonly belowCutoff: readonly string[];
  readonly hiddenByClass: readonly string[];
}

export const defaultDrawSettings: DrawSettings = {
  draw: "outline",
  widthPx: 2,
  opacity: 100,
  colourBy: "class",
  cutoff: 0.4,
};

export const layerOpacityGamma = 2.2;

export const currentRingFloor = 0.5;

export function layerOpacityOf(share: number): number {
  return Math.max(0, share) ** layerOpacityGamma;
}

export function shownAlphaOf(layerOpacity: number): number {
  return Math.max(0, layerOpacity) ** (1 / layerOpacityGamma);
}

export function currentRingShare(share: number): number {
  return currentRingFloor + (1 - currentRingFloor) * share;
}

export function clampOpacity(opacity: number): number {
  return Math.min(maxDrawOpacity, Math.max(minDrawOpacity, Math.round(opacity)));
}

export function scoreColour(score: number): Rgba {
  const at = Math.min(1, Math.max(0, score));
  const mix = (low: number, high: number) => Math.round(low + (high - low) * at);
  return [
    mix(scoreLow[0], scoreHigh[0]),
    mix(scoreLow[1], scoreHigh[1]),
    mix(scoreLow[2], scoreHigh[2]),
    255,
  ];
}

export function confidenceTint(score: number): Rgba {
  return confidenceTints[confidenceBand(score)];
}

export function objectColour(object: DrawnObject, by: ColourMode): Rgba {
  if (by === "score") return scoreColour(object.score);
  if (by === "decision") return decisionColours[object.decision ?? "open"];
  return object.classColour ?? classColors[object.className];
}

function withAlpha(color: Rgba, alpha: number): Rgba {
  return [color[0], color[1], color[2], Math.round(color[3] * alpha)];
}

function centreOf(ring: ArrayLike<number>): { x: number; y: number } {
  const count = ring.length / 2;
  let x = 0;
  let y = 0;
  for (let index = 0; index < count; index++) {
    x += ring[index * 2] ?? 0;
    y += ring[index * 2 + 1] ?? 0;
  }
  return { x: x / count, y: y / count };
}

const minimumRingNumbers = 6;

export const isPointCell = (object: Pick<DrawnObject, "kind" | "ring">): boolean =>
  object.kind === "cell" && object.ring.length >= 2 && object.ring.length < minimumRingNumbers;

export interface DrawnGroups {
  readonly visible: readonly DrawnObject[];
  readonly main: ShapeData | null;
  readonly below: ShapeData | null;
  readonly scope: readonly string[];
  readonly belowCutoff: readonly string[];
  readonly hiddenByClass: readonly string[];
}

const noHiddenClasses: ReadonlySet<ClassName> = new Set();

const hiddenOf = (settings: DrawSettings) => settings.hiddenClasses ?? noHiddenClasses;

const currentDotOf = ({ settings, current }: DrawOptions) =>
  settings.draw === "dots" ? (current?.id ?? null) : null;

function groupObjects(options: DrawOptions): DrawnGroups {
  const { objects, settings, detail } = options;
  const hidden = hiddenOf(settings);
  const currentDot = currentDotOf(options);
  const visible = objects.filter((object) => !hidden.has(object.className));
  const dotted = (object: DrawnObject) =>
    (settings.draw === "dots" && object.kind === "cell") || isPointCell(object);
  const shapesOf = (group: readonly DrawnObject[], alpha: number): ShapeData | null => {
    if (group.length === 0) return null;
    const colored = (object: DrawnObject) =>
      withAlpha(objectColour(object, settings.colourBy), alpha);
    const polygons: PolygonInput[] = [];
    for (const object of group) {
      if (!dotted(object)) pushShape(polygons, object, colored(object));
    }
    const dots = group
      .filter((object) => dotted(object) && (object.id !== currentDot || isPointCell(object)))
      .map((object) => ({ ...centreOf(object.ring), color: colored(object) }));
    return {
      ...(detail ? { detail } : {}),
      ...(polygons.length > 0 ? { polygons: polygonBatchFromRings(polygons) } : {}),
      ...(dots.length > 0 ? { points: pointBatchFromPoints(dots) } : {}),
    };
  };
  const below = visible.filter((object) => object.score < settings.cutoff);
  const above = visible.filter((object) => object.score >= settings.cutoff);
  return {
    visible,
    main: shapesOf(above, 1),
    below: shapesOf(below, belowCutoffAlpha),
    scope: objects.map((object) => object.id),
    belowCutoff: below.map((object) => object.id),
    hiddenByClass: objects
      .filter((object) => hidden.has(object.className))
      .map((object) => object.id),
  };
}

export function createObjectGrouping(): (options: DrawOptions) => DrawnGroups {
  let known: { readonly from: readonly unknown[]; readonly groups: DrawnGroups } | null = null;
  return (options) => {
    const { objects, settings } = options;
    const from = [
      objects,
      hiddenOf(settings),
      settings.cutoff,
      settings.colourBy,
      settings.draw === "dots",
      currentDotOf(options),
      options.detail,
    ];
    if (known === null || known.from.some((value, index) => value !== from[index])) {
      known = { from, groups: groupObjects(options) };
    }
    return known.groups;
  };
}

function styleOf(settings: DrawSettings, dashed: boolean): Partial<VectorStyle> {
  return {
    fillOpacity: settings.draw === "fill" ? filledAlpha : 0,
    lineWidthPx: settings.widthPx,
    pointRadiusPx: settings.widthPx + 2,
    casing: dashed ? null : { widthPx: 0.5, color: nearBlack, followsAlpha: true },
    ...(dashed ? { dash: belowCutoffDash } : {}),
  };
}

export function drawObjectOverlays(
  options: DrawOptions,
  groupsOf: (options: DrawOptions) => DrawnGroups = groupObjects,
): DrawnOverlays {
  const { settings } = options;
  const kind = options.kind ?? "nuclei";
  const groups = groupsOf(options);
  const share = clampOpacity(settings.opacity) / 100;
  const opacity = layerOpacityOf(share);
  const shown: ShownAlpha[] = [];

  const overlayFor = (shapes: ShapeData | null, part: string, dashed: boolean) => {
    if (shapes === null) return [];
    const alpha = dashed ? belowCutoffAlpha : 1;
    const overlay = createVectorOverlay({
      id: `${options.id}:${part}`,
      kind,
      shapes,
      style: styleOf(settings, dashed),
    });
    shown.push({
      part,
      outline: share * alpha,
      fill: settings.draw === "fill" ? share * alpha * shownAlphaOf(filledAlpha) : 0,
      dot: shapes.points ? share * alpha : null,
    });
    return [withOverlayState(overlay, { opacity })];
  };

  const overlays = [
    ...overlayFor(groups.main, "main", false),
    ...overlayFor(groups.below, "below", true),
  ];
  const picked = options.current;
  const current = picked ? groups.visible.find((object) => object.id === picked.id) : undefined;
  if (picked && current && isPointCell(current)) {
    const [x = 0, y = 0] = Array.from(current.ring);
    const halo = createVectorOverlay({
      id: `${options.id}:current`,
      kind,
      shapes: { points: pointBatchFromPoints([{ x, y, color: picked.tint ?? white }]) },
      style: {
        pointRadiusPx: settings.widthPx * 2 + 4,
        casing: { widthPx: 0.5, color: nearBlack, followsAlpha: true },
      },
    });
    const haloShare = currentRingShare(share);
    overlays.push({
      ...withOverlayState(halo, { opacity: layerOpacityOf(haloShare) }),
      order: halo.order - 1,
    });
    shown.push({ part: "current", outline: 0, fill: 0, dot: haloShare });
  } else if (picked && current) {
    const rings: PolygonInput[] = [];
    pushShape(rings, current, picked.tint ?? white);
    const ring = createVectorOverlay({
      id: `${options.id}:current`,
      kind,
      shapes: { polygons: polygonBatchFromRings(rings) },
      style: { fillOpacity: 0, lineWidthPx: settings.widthPx + 1, casing: null, dash: null },
    });
    const ringShare = currentRingShare(share);
    overlays.push({
      ...withOverlayState(ring, { opacity: layerOpacityOf(ringShare) }),
      order: ring.order + 2,
    });
    shown.push({ part: "current", outline: ringShare, fill: 0, dot: null });
  }
  return {
    overlays,
    shown,
    scope: groups.scope,
    belowCutoff: groups.belowCutoff,
    hiddenByClass: groups.hiddenByClass,
  };
}
