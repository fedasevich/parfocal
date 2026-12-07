import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewObject } from "@parfocal/api-client";
import { objectAtPoint } from "../src/viewer/stage-click-pick.ts";

const item = (object: string, kind: string, outline: number[]) =>
  ({ object, kind, outline }) as unknown as ReviewObject;

const region = item("R1", "region", [0, 0, 100, 0, 100, 100, 0, 100]);
const cellA = item("C1", "cell", [10, 10, 20, 10, 20, 20, 10, 20]);
const cellB = item("C2", "cell", [30, 10, 40, 10, 40, 20, 30, 20]);

test("a click inside a cell picks the cell over the region around it", () => {
  assert.equal(objectAtPoint([region, cellA, cellB], { x: 15, y: 15 }, 2), "C1");
});

test("a click just outside a cell picks the nearest cell within reach", () => {
  assert.equal(objectAtPoint([region, cellA, cellB], { x: 24, y: 15 }, 12), "C1");
  assert.equal(objectAtPoint([region, cellA, cellB], { x: 26, y: 15 }, 12), "C2");
});

test("a click on empty tissue inside a region picks the region", () => {
  assert.equal(objectAtPoint([region, cellA], { x: 80, y: 80 }, 2), "R1");
});

test("a click far from every object picks nothing", () => {
  assert.equal(objectAtPoint([region, cellA], { x: 500, y: 500 }, 2), null);
});

test("skipped objects are not picked", () => {
  assert.equal(
    objectAtPoint([region, cellA], { x: 15, y: 15 }, 2, (id) => id === "C1"),
    "R1",
  );
});
