import {
  type CameraProfile,
  classifyWheel,
  freshWheelClassifier,
  type WheelClassifier,
  type WheelDelta,
  type WheelMode,
  wheelIntent,
  type ZoomAnchor,
} from "@parfocal/viewer-engine";

export type StillCamera = { readonly x: number; readonly y: number; readonly scale: number };

export type StillWheelSettings = {
  readonly mode: WheelMode;
  readonly profile: CameraProfile;
  readonly invertZoom: boolean;
  readonly anchor: ZoomAnchor;
};

export type StillWheelInput = WheelDelta & { readonly shiftKey: boolean };

export type StillWheelPane = {
  readonly at: { readonly x: number; readonly y: number };
  readonly size: { readonly width: number; readonly height: number };
  readonly rotation: number;
};

export const freshStillWheel: WheelClassifier = freshWheelClassifier;

function slideOffset(rotation: number, dx: number, dy: number) {
  const turn = (-rotation * Math.PI) / 180;
  return {
    x: dx * Math.cos(turn) - dy * Math.sin(turn),
    y: dx * Math.sin(turn) + dy * Math.cos(turn),
  };
}

export function zoomStillAt(
  camera: StillCamera,
  factor: number,
  pane: StillWheelPane,
  anchor: ZoomAnchor = "cursor",
): StillCamera {
  const scale = camera.scale * factor;
  if (anchor === "centre") return { ...camera, scale };
  const toward = slideOffset(
    pane.rotation,
    pane.at.x - pane.size.width / 2,
    pane.at.y - pane.size.height / 2,
  );
  const shift = 1 / camera.scale - 1 / scale;
  return { x: camera.x + toward.x * shift, y: camera.y + toward.y * shift, scale };
}

export function panStill(
  camera: StillCamera,
  screen: { dx: number; dy: number },
  rotation: number,
): StillCamera {
  const move = slideOffset(rotation, screen.dx, screen.dy);
  return { ...camera, x: camera.x - move.x / camera.scale, y: camera.y - move.y / camera.scale };
}

export function stillWheel(
  classifier: WheelClassifier,
  settings: StillWheelSettings,
  input: StillWheelInput,
  camera: StillCamera,
  pane: StillWheelPane,
): { classifier: WheelClassifier; camera: StillCamera } {
  const next = classifyWheel(classifier, input);
  const intent = wheelIntent(settings.mode, next.device, input, settings.profile);
  if (intent.kind === "pan") {
    return { classifier: next, camera: panStill(camera, intent, pane.rotation) };
  }
  const octaves = settings.invertZoom ? -intent.octaves : intent.octaves;
  return {
    classifier: next,
    camera: zoomStillAt(camera, 2 ** octaves, pane, settings.anchor),
  };
}
