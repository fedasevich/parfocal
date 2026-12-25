import type { SlideArea } from "../camera/camera.ts";

export interface RasterData {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array<ArrayBuffer> | Uint8ClampedArray<ArrayBuffer>;
  readonly area: SlideArea;
  readonly smooth: boolean;
}
