import assert from "node:assert/strict";
import { test } from "node:test";
import { createLinkedViews, relinkViews, unlinkViews } from "@parfocal/viewer-engine";
import {
  formatDegrees,
  moveCameraKeepingRotation,
  offsetFromRegistration,
  parseDegrees,
  rotatePane,
  rotationOfView,
  turnPanes,
  wrapDegrees,
} from "../src/screens/viewer-tools/link-camera.ts";

const panes = ["left", "right"] as const;
const camera = { x: 100, y: 200, scale: 1 };

const unlinkedWithViews = () => {
  const start = moveCameraKeepingRotation(unlinkViews(createLinkedViews(panes)), "left", camera);
  return moveCameraKeepingRotation(start, "right", camera);
};

test("rotating one pane while linked turns both", () => {
  const turned = rotatePane(createLinkedViews(panes), "left", camera, { by: 15 });
  assert.equal(rotationOfView(turned.views.left), 15);
  assert.equal(rotationOfView(turned.views.right), 15);
});

test("rotating while unlinked turns only that pane", () => {
  const turned = rotatePane(unlinkedWithViews(), "right", camera, { by: 30 });
  assert.equal(rotationOfView(turned.views.left), 0);
  assert.equal(rotationOfView(turned.views.right), 30);
});

test("relinking keeps the rotation difference between panes", () => {
  let state = rotatePane(unlinkedWithViews(), "right", camera, { by: 45 });
  state = relinkViews(state, "left");
  state = rotatePane(state, "left", camera, { by: 15 });
  assert.equal(rotationOfView(state.views.left), 15);
  assert.equal(rotationOfView(state.views.right), 60);
});

test("panning a rotated pane keeps its rotation", () => {
  let state = rotatePane(createLinkedViews(panes), "left", camera, { by: 90 });
  state = moveCameraKeepingRotation(state, "left", { x: 300, y: 200, scale: 2 });
  assert.equal(rotationOfView(state.views.left), 90);
  assert.equal(rotationOfView(state.views.right), 90);
  assert.equal(state.views.right?.x, 300);
});

test("reset returns a pane to zero and angles wrap", () => {
  const turned = rotatePane(createLinkedViews(panes), "left", camera, { by: 170 });
  const over = rotatePane(turned, "left", camera, { by: 30 });
  assert.equal(rotationOfView(over.views.left), -160);
  assert.equal(rotationOfView(rotatePane(over, "left", camera, { to: 0 }).views.left), 0);
  assert.equal(wrapDegrees(180), 180);
  assert.equal(wrapDegrees(-180), 180);
  assert.equal(wrapDegrees(360), 0);
  assert.equal(wrapDegrees(-190), 170);
});

test("a registration turns into the offset that lines the right pane up with the left", () => {
  const size = { width: 1600, height: 1000 };
  const still = offsetFromRegistration(
    { rotation: 0, shiftX: 0.1, shiftY: -0.05, score: 1 },
    size,
    { x: 300, y: 400 },
  );
  assert.equal(still.x, 160);
  assert.equal(still.y, -50);
  const turned = offsetFromRegistration({ rotation: 90, shiftX: 0, shiftY: 0, score: 1 }, size, {
    x: 800,
    y: 500,
  });
  assert.ok(Math.abs(turned.x) < 1e-9 && Math.abs(turned.y) < 1e-9);
  assert.equal(turned.rotation, -90);
});

const four = ["left", "right", "bottomLeft", "bottomRight"] as const;

test("a typed angle reads whole and decimal degrees and wraps", () => {
  assert.equal(parseDegrees("37"), 37);
  assert.equal(parseDegrees(" 37.25° "), 37.3);
  assert.equal(parseDegrees("12,5"), 12.5);
  assert.equal(parseDegrees("-90"), -90);
  assert.equal(parseDegrees("−45"), -45);
  assert.equal(parseDegrees("+400"), 40);
  assert.equal(parseDegrees("270"), -90);
  assert.equal(parseDegrees(".5"), 0.5);
  assert.equal(formatDegrees(-0), "0");
  assert.equal(formatDegrees(375.04), "15");
});

test("a typed angle refuses what is not a number", () => {
  for (const bad of ["", "abc", "1e3", "12deg", "--5", "4 5", "Infinity"]) {
    assert.equal(parseDegrees(bad), null, bad);
  }
});

const turn = (
  state: ReturnType<typeof unlinkedWithViews>,
  pane: (typeof panes)[number],
  change: { by: number } | { to: number },
  together: boolean,
) => turnPanes(state, pane, camera, change, { together, panes, home: "left" });

test("turning alone while linked turns only that pane and keeps the link", () => {
  const start = moveCameraKeepingRotation(createLinkedViews(panes), "left", camera);
  const turned = turn(start, "left", { to: 37 }, false);
  assert.equal(turned.linked, true);
  assert.equal(rotationOfView(turned.views.left), 37);
  assert.equal(rotationOfView(turned.views.right), 0);
  const panned = moveCameraKeepingRotation(turned, "left", { x: 150, y: 200, scale: 1 });
  assert.equal(panned.views.right?.x, 150);
  assert.equal(rotationOfView(panned.views.right), 0);
});

test("turning together while linked turns every pane by the same amount", () => {
  let state = turn(
    moveCameraKeepingRotation(createLinkedViews(panes), "left", camera),
    "right",
    { to: 20 },
    false,
  );
  state = turn(state, "left", { to: 37 }, true);
  assert.equal(rotationOfView(state.views.left), 37);
  assert.equal(rotationOfView(state.views.right), 57);
});

test("turning together while unlinked turns every pane by the same amount", () => {
  let state = turn(unlinkedWithViews(), "right", { by: 30 }, false);
  state = turn(state, "right", { to: 45 }, true);
  assert.equal(state.linked, false);
  assert.equal(rotationOfView(state.views.left), 15);
  assert.equal(rotationOfView(state.views.right), 45);
});

test("turning together reaches all four panes and wraps each one", () => {
  let state = unlinkViews(createLinkedViews(four));
  for (const pane of four) state = moveCameraKeepingRotation(state, pane, camera);
  state = turnPanes(
    state,
    "bottomLeft",
    camera,
    { to: 170 },
    {
      together: false,
      panes: four,
      home: "left",
    },
  );
  state = turnPanes(
    state,
    "left",
    camera,
    { by: 30 },
    { together: true, panes: four, home: "left" },
  );
  assert.deepEqual(
    four.map((pane) => rotationOfView(state.views[pane])),
    [30, 30, -160, 30],
  );
});
