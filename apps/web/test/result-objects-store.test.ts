import assert from "node:assert/strict";
import { test } from "node:test";
import { publishResultObjects, resultObjectsOf } from "../src/annotations/result-objects.ts";

test("an outline moved without a new point is published", () => {
  publishResultObjects("slide", [{ id: "T1", ring: [0, 0, 10, 0, 10, 10] }]);
  const first = resultObjectsOf("slide");
  publishResultObjects("slide", [{ id: "T1", ring: [0, 0, 10, 0, 10, 10] }]);
  assert.equal(resultObjectsOf("slide"), first);
  publishResultObjects("slide", [{ id: "T1", ring: [5, 5, 15, 5, 15, 15] }]);
  assert.deepEqual(resultObjectsOf("slide")[0]?.ring, [5, 5, 15, 5, 15, 15]);
});
