import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RegionNucleus } from "../src/aiseg/region-pass.ts";
import { autoModel, autoSource, withAutoRun } from "../src/annotations/auto-run.ts";
import { createDocument } from "../src/annotations/document.ts";

const nucleus = (x: number, y: number): RegionNucleus => ({
  ring: new Float32Array([x, y, x + 4, y, x + 4, y + 4, x, y + 4]),
  centroid: { x: x + 2, y: y + 2 },
  score: 0.9,
});

describe("withAutoRun", () => {
  it("keeps the document as it is when a tile with no nuclei comes before any run", () => {
    const doc = createDocument();
    assert.equal(withAutoRun(doc, 1, null, []), doc);
  });

  it("adds the run once a later tile finds nuclei", () => {
    const empty = withAutoRun(createDocument(), 1, "tumor", []);
    const next = withAutoRun(empty, 1, "tumor", [nucleus(10, 10), nucleus(30, 30)]);
    const run = next.runs.get(1);
    assert.ok(run);
    assert.equal(run.model, autoModel);
    assert.equal(run.source, autoSource);
    assert.equal(run.classKey, "tumor");
  });

  it("removes a run it added when the nuclei go back to none", () => {
    const added = withAutoRun(createDocument(), 1, null, [nucleus(10, 10)]);
    const removed = withAutoRun(added, 1, null, []);
    assert.equal(removed.runs.has(1), false);
  });

  it("lets a second drag start clean after a first drag found nothing", () => {
    const first = withAutoRun(createDocument(), 1, null, []);
    const second = withAutoRun(first, 1, null, [nucleus(50, 50)]);
    assert.equal(second.runs.size, 1);
  });
});
