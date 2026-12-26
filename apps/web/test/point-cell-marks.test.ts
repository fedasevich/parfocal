import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewObject } from "@parfocal/api-client";
import { objectAtPoint } from "../src/viewer/stage-click-pick.ts";
import { outlineArea, outlineCentre, placedObjects } from "../src/viewer/stage-geometry.ts";

const objectOf = (object: string, kind: "cell" | "region", outline: number[]): ReviewObject => ({
  object,
  kind,
  number: 1,
  class_name: "Tumor",
  score: 0.9,
  size_mm: null,
  other_class: null,
  outline,
});

const point = objectOf("C1", "cell", [400, 300]);
const region = objectOf("T1", "region", [0, 0, 900, 0, 900, 900, 0, 900]);

test("a point cell is placed, and framed around its point", () => {
  assert.deepEqual(
    placedObjects([point, region]).map(({ id, ring }) => [id, ring.length]),
    [
      ["C1", 2],
      ["T1", 8],
    ],
  );
  assert.deepEqual(outlineArea(point.outline, 100), { x: 350, y: 250, width: 100, height: 100 });
  const centre = outlineCentre(point.outline);
  assert.deepEqual([centre?.x, centre?.y], [400, 300]);
});

test("a click near a point cell picks it, and further away the region around it", () => {
  assert.equal(objectAtPoint([region, point], { x: 405, y: 304 }, 12), "C1");
  assert.equal(objectAtPoint([region, point], { x: 440, y: 300 }, 12), "T1");
  assert.equal(objectAtPoint([objectOf("T2", "region", [400, 300])], { x: 400, y: 300 }, 12), null);
});
