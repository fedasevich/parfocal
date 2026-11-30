import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultCameraProfile, wheelEventOctaves } from "@parfocal/viewer-engine";
import {
  freshStillWheel,
  type StillCamera,
  type StillWheelInput,
  type StillWheelSettings,
  stillWheel,
  zoomStillAt,
} from "../src/screens/review/still-wheel.ts";

const settings: StillWheelSettings = {
  mode: "auto",
  profile: defaultCameraProfile,
  invertZoom: false,
  anchor: "cursor",
};

const close = (actual: number, wanted: number) =>
  assert.ok(Math.abs(actual - wanted) < 1e-6, `${actual} is not ${wanted}`);

const size = { width: 800, height: 600 };
const start: StillCamera = { x: 1000, y: 1000, scale: 0.5 };

const wheel = (change: Partial<StillWheelInput>): StillWheelInput => ({
  deltaX: 0,
  deltaY: 0,
  deltaMode: 0,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...change,
});

function slideAt(camera: StillCamera, at: { x: number; y: number }, rotation: number) {
  const turn = (-rotation * Math.PI) / 180;
  const dx = at.x - size.width / 2;
  const dy = at.y - size.height / 2;
  return {
    x: camera.x + (dx * Math.cos(turn) - dy * Math.sin(turn)) / camera.scale,
    y: camera.y + (dx * Math.sin(turn) + dy * Math.cos(turn)) / camera.scale,
  };
}

test("zooms one mouse notch by the single viewer's step, not a fixed factor per event", () => {
  const notch = wheel({ deltaY: -100 });
  const { camera } = stillWheel(freshStillWheel, settings, notch, start, {
    at: { x: 400, y: 300 },
    size,
    rotation: 0,
  });
  const octaves = wheelEventOctaves(notch, defaultCameraProfile).octaves;
  close(Math.log2(camera.scale / start.scale), octaves);
});

test("pans on a two finger trackpad scroll instead of racing the zoom", () => {
  let classifier = freshStillWheel;
  let camera = start;
  for (let step = 0; step < 60; step += 1) {
    const result = stillWheel(classifier, settings, wheel({ deltaY: -2.5 }), camera, {
      at: { x: 400, y: 300 },
      size,
      rotation: 0,
    });
    classifier = result.classifier;
    camera = result.camera;
  }
  assert.equal(camera.scale, start.scale);
  assert.ok(camera.y < start.y);
});

test("zooms a pinch burst by no more than the single viewer would", () => {
  let camera = start;
  let total = 0;
  for (let step = 0; step < 30; step += 1) {
    const pinch = wheel({ deltaY: -1.5, ctrlKey: true });
    total += wheelEventOctaves(pinch, defaultCameraProfile).octaves;
    camera = stillWheel(freshStillWheel, settings, pinch, camera, {
      at: { x: 400, y: 300 },
      size,
      rotation: 0,
    }).camera;
  }
  close(Math.log2(camera.scale / start.scale), total);
  assert.ok(camera.scale / start.scale < 4);
});

for (const rotation of [0, 90, 37]) {
  test(`keeps the slide point under the pointer fixed at ${rotation}°`, () => {
    const at = { x: 620, y: 140 };
    const before = slideAt(start, at, rotation);
    const after = zoomStillAt(start, 1.6, { at, size, rotation });
    const still = slideAt(after, at, rotation);
    close(still.x, before.x);
    close(still.y, before.y);
  });
}

test("zooms around the centre when the anchor setting says so", () => {
  const after = zoomStillAt(start, 2, { at: { x: 10, y: 10 }, size, rotation: 0 }, "centre");
  assert.deepEqual(after, { x: start.x, y: start.y, scale: 1 });
});

test("follows the invert zoom setting", () => {
  const { camera } = stillWheel(
    freshStillWheel,
    { ...settings, invertZoom: true },
    wheel({ deltaY: -100 }),
    start,
    { at: { x: 400, y: 300 }, size, rotation: 0 },
  );
  assert.ok(camera.scale < start.scale);
});
