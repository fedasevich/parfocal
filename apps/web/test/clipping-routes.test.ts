import assert from "node:assert/strict";
import { test } from "node:test";
import { changeMap, clippingRoutes } from "../src/viewer/slide-maps.ts";
import type { ViewerEngine } from "../src/viewer/viewer-engine.ts";

test("a swipe asks for the Viv route and gives the chosen route back after it", () => {
  const engine = {} as ViewerEngine;
  let told = 0;
  const source = clippingRoutes(
    { wanted: () => "custom-webgpu", subscribe: () => () => {} },
    engine,
  );
  const leave = source.subscribe(() => told++);
  assert.equal(source.wanted(), "custom-webgpu");
  for (const map of ["swipe", "swipe-task"] as const) {
    changeMap(engine, { map, pair: null });
    assert.equal(source.wanted(), "viv");
  }
  changeMap(engine, { map: "density", pair: null });
  assert.equal(source.wanted(), "custom-webgpu");
  leave();
  changeMap(engine, { map: "swipe", pair: null });
  assert.equal(told, 3);
});
