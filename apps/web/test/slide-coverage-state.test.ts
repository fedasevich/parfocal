import assert from "node:assert/strict";
import { test } from "node:test";
import { coverageGrid, coveragePercent, createCoverageTracker } from "@parfocal/viewer-engine";
import { keptCoverage, type SlideCoverageState } from "../src/viewer/slide-coverage.ts";

test("a pan over unseen tissue changes the state of the stage only with the percent", async () => {
  const slide = { width: 46_000, height: 32_914 };
  const tracker = createCoverageTracker({
    grid: coverageGrid(slide),
    micronsPerPixel: 0.499,
    send: () => Promise.resolve(null),
  });
  let shown: SlideCoverageState | null = null;
  let seen = 0;
  let renders = 0;
  tracker.subscribe(() => {
    seen += 1;
    const next = keptCoverage(shown, {
      tracker,
      percent: coveragePercent(tracker.share()),
      loaded: true,
      tissue: null,
    });
    if (next !== shown) renders += 1;
    shown = next;
  });
  for (let step = 0; step < 300; step += 1) {
    tracker.observe({ x: 4000 + step * 60, y: 9000, zoom: 0 }, { width: 1440, height: 900 });
  }
  assert.ok(seen > 200, `${seen} changes`);
  assert.ok(renders <= 5, `${renders} renders for ${seen} changes`);
  console.log(`${seen} changes, ${renders} renders`);
  await tracker.dispose();
});
