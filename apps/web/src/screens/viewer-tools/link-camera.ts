import {
  type LinkedView,
  type LinkedViews,
  moveView,
  type Registration,
  relinkViews,
  unlinkViews,
  type ViewOffset,
} from "@parfocal/viewer-engine";
import type { Camera } from "../review/slide-still.tsx";

export const rotationStep = 15;

export function viewOfCamera(camera: Camera | null, rotation = 0): LinkedView | null {
  return camera === null
    ? null
    : { x: camera.x, y: camera.y, zoom: Math.log2(camera.scale), rotation };
}

export function cameraOfView(view: LinkedView | null): Camera | null {
  return view === null ? null : { x: view.x, y: view.y, scale: 2 ** view.zoom };
}

export function rotationOfView(view: LinkedView | null): number {
  return view === null ? 0 : wrapDegrees(view.rotation);
}

export function offsetFromRegistration(
  registration: Registration,
  size: { width: number; height: number },
  centre: { x: number; y: number },
): ViewOffset {
  const radians = (registration.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const rx = centre.x - size.width / 2;
  const ry = centre.y - size.height / 2;
  return {
    x: rx * cos - ry * sin + size.width / 2 + registration.shiftX * size.width - centre.x,
    y: rx * sin + ry * cos + size.height / 2 + registration.shiftY * size.height - centre.y,
    zoom: 0,
    rotation: -registration.rotation,
  };
}

export function wrapDegrees(degrees: number): number {
  const turn = Math.round((((degrees % 360) + 360) % 360) * 10) / 10;
  return turn > 180 ? Math.round((turn - 360) * 10) / 10 : turn === 360 ? 0 : turn;
}

export function parseDegrees(text: string): number | null {
  const cleaned = text.trim().replace(/°$/, "").trim().replace(",", ".");
  if (!/^[-+−]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const degrees = Number(cleaned.replace("−", "-"));
  return Number.isFinite(degrees) ? wrapDegrees(degrees) : null;
}

export const formatDegrees = (degrees: number): string => String(wrapDegrees(degrees));

export type TurnChange = { by: number } | { to: number };

export function moveCameraKeepingRotation<Pane extends string>(
  state: LinkedViews<Pane>,
  pane: NoInfer<Pane>,
  camera: Camera | null,
): LinkedViews<Pane> {
  return moveView(state, pane, viewOfCamera(camera, rotationOfView(state.views[pane])));
}

export function rotatePane<Pane extends string>(
  state: LinkedViews<Pane>,
  pane: NoInfer<Pane>,
  shown: Camera,
  change: TurnChange,
): LinkedViews<Pane> {
  const current = state.views[pane] ?? viewOfCamera(shown);
  if (current === null) return state;
  const rotation = wrapDegrees("by" in change ? current.rotation + change.by : change.to);
  return moveView(state, pane, { ...current, rotation });
}

export function turnPanes<Pane extends string>(
  state: LinkedViews<Pane>,
  pane: NoInfer<Pane>,
  shown: Camera,
  change: TurnChange,
  options: { together: boolean; panes: readonly NoInfer<Pane>[]; home: NoInfer<Pane> },
): LinkedViews<Pane> {
  const current = state.views[pane] ?? viewOfCamera(shown);
  if (current === null) return state;
  const from = wrapDegrees(current.rotation);
  const to = wrapDegrees("by" in change ? from + change.by : change.to);
  if (!options.together) {
    if (!state.linked) return rotatePane(state, pane, shown, { to });
    return relinkViews(rotatePane(unlinkViews(state), pane, shown, { to }), options.home);
  }
  if (state.linked) return moveView(state, pane, { ...current, rotation: to });
  const by = to - from;
  return options.panes.reduce((next, each) => {
    const view = each === pane ? current : next.views[each];
    if (view === null) return next;
    return moveView(next, each, { ...view, rotation: wrapDegrees(view.rotation + by) });
  }, state);
}
