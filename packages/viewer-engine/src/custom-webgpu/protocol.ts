import type { SlideLook } from "../engine/contrast.ts";
import type { Rgba } from "../overlay/batch-types.ts";

export interface FrameView {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly width: number;
  readonly height: number;
}

export interface SetCasing {
  readonly widthPx: number;
  readonly color: Rgba;
  readonly followsAlpha: boolean;
}

export interface InstanceRanges {
  readonly triangles?: readonly number[];
  readonly segments?: readonly number[];
  readonly repeats?: readonly number[];
  readonly points?: readonly number[];
}

export interface SetDraw {
  readonly kind: "set";
  readonly ranges?: InstanceRanges;
  readonly id: string;
  readonly fillAlpha: number;
  readonly alpha: number;
  readonly lineWidthPx: number;
  readonly lineColor: Rgba | null;
  readonly casing: SetCasing | null;
  readonly dash: readonly [on: number, off: number] | null;
  readonly pointRadiusPx: number;
}

export interface RasterDraw {
  readonly kind: "raster";
  readonly id: string;
  readonly alpha: number;
  readonly area: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export interface PinDraw {
  readonly kind: "pins";
  readonly id: string;
  readonly alpha: number;
  readonly sizePx: number;
}

export interface PinFrames {
  readonly width: number;
  readonly height: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly openX: number;
  readonly resolvedX: number;
  readonly y: number;
}

export interface LabelDraw {
  readonly kind: "labels";
  readonly id: string;
  readonly glyphsId: string;
  readonly alpha: number;
  readonly fill: Rgba;
  readonly text: Rgba;
  readonly borderPx: number;
}

export type LayerDraw = SetDraw | RasterDraw | PinDraw | LabelDraw;

export interface FrameState {
  readonly tiles: ArrayBuffer;
  readonly tileCount: number;
  readonly nearest: boolean;
  readonly look: SlideLook;
  readonly view: FrameView;
  readonly layers: readonly LayerDraw[];
}

export interface SetCounts {
  readonly triangles: number;
  readonly segments: number;
  readonly repeats?: number;
  readonly points: number;
}

export type RenderRequest =
  | { readonly type: "init"; readonly canvas: OffscreenCanvas; readonly timing?: boolean }
  | { readonly type: "resize"; readonly width: number; readonly height: number }
  | {
      readonly type: "atlas";
      readonly tileSize: number;
      readonly layers: number;
      readonly keep: boolean;
    }
  | {
      readonly type: "tile";
      readonly layer: number;
      readonly width: number;
      readonly height: number;
      readonly rgba: ArrayBuffer;
    }
  | {
      readonly type: "set";
      readonly id: string;
      readonly data: ArrayBuffer;
      readonly counts: SetCounts;
    }
  | {
      readonly type: "raster";
      readonly id: string;
      readonly width: number;
      readonly height: number;
      readonly rgba: ArrayBuffer;
      readonly smooth: boolean;
    }
  | {
      readonly type: "pinAtlas";
      readonly width: number;
      readonly height: number;
      readonly rgba: ArrayBuffer;
      readonly frames: PinFrames;
    }
  | {
      readonly type: "glyphAtlas";
      readonly width: number;
      readonly height: number;
      readonly rgba: ArrayBuffer;
    }
  | { readonly type: "drop"; readonly id: string }
  | { readonly type: "frame"; readonly id: number; readonly frame: FrameState }
  | { readonly type: "lose" }
  | { readonly type: "restore" }
  | { readonly type: "destroy" };

export type RenderErrorSource = "start" | "uncaptured" | "device-lost";

export type RenderResponse =
  | { readonly type: "ready"; readonly maxLayers: number }
  | { readonly type: "drawn"; readonly id: number }
  | { readonly type: "gpuTime"; readonly ms: number }
  | {
      readonly type: "leftOut";
      readonly id: string;
      readonly bytes: number;
      readonly limit: number;
    }
  | { readonly type: "error"; readonly source: RenderErrorSource; readonly message: string };

export const renderWorkerName = "parfocal-render";

export const tileInstanceFloats = 8;

export const triangleInstanceBytes = 28;

export const segmentInstanceBytes = 28;

export const pointInstanceBytes = 12;

export const labelBoxInstanceBytes = 28;

export const glyphInstanceBytes = 40;
