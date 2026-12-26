import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clampSlideBrightness,
  clampSlideContrast,
  createViewerEngine,
  slideBrightnessFactor,
  slideContrastFactor,
  slideLookOf,
} from "../src/index.ts";
import { FakeContainer, FakeFrames, FakeRenderer, FakeResize, FakeSource } from "./engine-fakes.ts";

function setup() {
  const renderer = new FakeRenderer();
  const engine = createViewerEngine({
    createRenderer: renderer.create,
    openSlide: new FakeSource().open,
    frames: new FakeFrames(),
    observeResize: new FakeResize().observe,
  });
  return { engine, renderer, container: new FakeContainer() };
}

test("brightness is clamped to 20 to 140 and rounded to a whole percent", () => {
  assert.equal(clampSlideBrightness(5), 20);
  assert.equal(clampSlideBrightness(400), 140);
  assert.equal(clampSlideBrightness(87.4), 87);
  assert.equal(clampSlideBrightness(Number.NaN), 100);
  assert.equal(slideBrightnessFactor(60), 0.6);
});

test("contrast is clamped to 50 to 200 and rounded to a whole percent", () => {
  assert.equal(clampSlideContrast(5), 50);
  assert.equal(clampSlideContrast(400), 200);
  assert.equal(clampSlideContrast(87.4), 87);
  assert.equal(clampSlideContrast(Number.NaN), 100);
  assert.equal(slideContrastFactor(150), 1.5);
});

test("the look leaves a slide alone at 100% and turns contrast around middle grey", () => {
  assert.deepEqual(slideLookOf(1, 1), { gain: 1, offset: 0 });
  assert.deepEqual(slideLookOf(0.6, 1), { gain: 0.6, offset: 0 });
  const strong = slideLookOf(1, 2);
  assert.equal(0.5 * strong.gain + strong.offset, 0.5);
  assert.equal(0.75 * strong.gain + strong.offset, 1);
});

test("a mounted route gets the contrast once at the start and then every change", () => {
  const { engine, renderer, container } = setup();
  engine.setSlideContrast(150);
  engine.mount(container);
  engine.setSlideContrast(150);
  engine.setSlideContrast(20);
  assert.deepEqual(renderer.last().contrast, [1.5, 0.5]);
  assert.equal(engine.getSlideContrast(), 50);
});

test("a mounted route starts at 100% and gets every later change as a factor", () => {
  const { engine, renderer, container } = setup();
  engine.mount(container);
  const route = renderer.last();
  assert.deepEqual(route.brightness, [1]);
  engine.setSlideBrightness(60);
  engine.setSlideBrightness(60);
  engine.setSlideBrightness(300);
  assert.deepEqual(route.brightness, [1, 0.6, 1.4]);
  assert.equal(engine.getSlideBrightness(), 140);
});

test("brightness set before mounting reaches the route on mount", () => {
  const { engine, renderer, container } = setup();
  engine.setSlideBrightness(40);
  engine.mount(container);
  assert.deepEqual(renderer.last().brightness, [0.4]);
});
