import { guidedZoomLimit, type StageArea, type StageStart } from "./stage-geometry.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export type KeptPlace = { readonly x: number; readonly y: number; readonly z: number };

const openedAt = new WeakMap<ViewerEngine, { readonly object: string | undefined }>();

export function holdOpeningPlace(engine: ViewerEngine, object: string | undefined): void {
  openedAt.set(engine, { object });
}

export function opensAtPlace(engine: ViewerEngine, object: string | undefined): boolean {
  const held = openedAt.get(engine);
  return held !== undefined && held.object === object;
}

export function flyAtOpening(
  engine: ViewerEngine,
  object: string | undefined,
  area: StageArea | null,
): void {
  if (area !== null && !opensAtPlace(engine, object)) void engine.flyToArea(area, guidedZoomLimit);
}

const share = (value: number, whole: number) =>
  Number(Math.min(1, Math.max(0, value / whole)).toFixed(6));

export function placeOf(
  camera: { x: number; y: number; zoom: number },
  slide: { width: number; height: number },
  fitZoom: number,
): KeptPlace {
  return {
    x: share(camera.x, slide.width),
    y: share(camera.y, slide.height),
    z: Number(Math.min(2 ** 20, Math.max(1, 2 ** (camera.zoom - fitZoom))).toFixed(4)),
  };
}

const shows = (pathname: string, slideId: string) => pathname.endsWith(`/slides/${slideId}`);

const shareIn = (params: URLSearchParams, name: string): number | undefined => {
  const raw = params.get(name);
  const value = raw === null || raw === "" ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
};

export function placeInAddress(
  address: { readonly pathname: string; readonly search: string },
  slideId: string,
): StageStart | undefined {
  if (!shows(address.pathname, slideId)) return undefined;
  const params = new URLSearchParams(address.search);
  const x = shareIn(params, "x");
  const y = shareIn(params, "y");
  if (x === undefined || y === undefined || x > 1 || y > 1) return undefined;
  return { x, y, scale: shareIn(params, "z") ?? 1 };
}

export function addressAt(
  address: { readonly pathname: string; readonly search: string; readonly hash: string },
  slideId: string,
  place: KeptPlace,
  object: string | null | undefined,
): string | null {
  if (!shows(address.pathname, slideId)) return null;
  const params = new URLSearchParams(address.search);
  const before = params.toString();
  params.set("x", String(place.x));
  params.set("y", String(place.y));
  params.set("z", String(place.z));
  if (object === null) params.delete("object");
  else if (object !== undefined) params.set("object", object);
  return params.toString() === before
    ? null
    : `${address.pathname}?${params.toString()}${address.hash}`;
}

export function replaceAddress(next: string): void {
  History.prototype.replaceState.call(window.history, window.history.state, "", next);
}
