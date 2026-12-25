import assert from "node:assert/strict";
import { test } from "node:test";
import { minimapBox } from "@parfocal/ui/lib/minimap-box";
import { placeMinimap } from "../src/screens/viewer-tools/minimap-placement.ts";
import {
  annotateHome,
  annotateSpots,
  mapBoxOf,
} from "../src/screens/viewer-tools/minimap-scenes.ts";

const size = { width: 1048, height: 856 };
const _areaObjects = ["T1", "T2", "T3", "T4", "T5"];

test("an open thread or the cells panel pushes the annotate map out of their corner", () => {
  const camera = annotateHome(size);
  const bottomRight = placeMinimap(
    size,
    minimapBox("compact", annotateSpots(camera, size).extent),
    [],
    [],
  );
  assert.equal(bottomRight.corner, "bottom-right");
  const thread = annotateSpots(camera, size, {
    openThread: [size.width - 330, size.height - 300, 316, 280],
  });
  assert.notEqual(
    placeMinimap(size, mapBoxOf(thread), thread.hot, thread.blocked).corner,
    "bottom-right",
  );
  const panel = annotateSpots(camera, size, { cellsPanel: [0, size.height - 300, 260, 300] });
  assert.equal(panel.blocked.length, 4);
});

const _viewerInput = {
  camera: { x: 800, y: 500, scale: 1 },
  size,
  blockLeft: false,
  blockToast: false,
  cells: [],
  currentCell: undefined,
  pins: [],
  proposals: [],
  openThread: null,
  cellsPanel: null,
};

test("with the bottom dock the annotate map blocks the moved bar", () => {
  const camera = { x: 800, y: 500, scale: 1 };
  const spots = annotateSpots(camera, size, {}, true);
  assert.ok(spots.blocked.some((rect) => rect[1] === 12 && rect[0] + rect[2] === size.width - 12));
});
