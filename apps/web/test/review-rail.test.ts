import assert from "node:assert/strict";
import { test } from "node:test";
import { keyRegistry } from "../src/keys/catalogue.ts";
import { keyLabeller } from "../src/keys/key-labels.ts";
import { reviewRail } from "../src/screens/viewer-tools/rails.ts";

const label = keyLabeller(keyRegistry.defs, undefined);
const rail = reviewRail.flat();

test("the review rail holds the five tools with V, H, L, C and S badges", () => {
  assert.deepEqual(
    rail.map((item) => [item.tool, item.action && label(item.action)]),
    [
      ["select", "V"],
      ["hand", "H"],
      ["ruler", "L"],
      ["comment", "C"],
      ["smart", "S"],
    ],
  );
});
