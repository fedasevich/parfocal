import assert from "node:assert/strict";
import { test } from "node:test";
import { lookOf } from "../src/viewer/look-lock.ts";
import {
  channelView,
  displayOf,
  freeColor,
  parseKept,
  spreadOf,
  withChoices,
} from "../src/viewer/slide-channels.ts";
import { contrastAfterKey } from "../src/viewer/slide-contrast.ts";

const dapi = { name: "DAPI", color: [0, 0, 255], window: null } as const;

test("the spread is measured where light fell and leaves out haze and the brightest few", () => {
  const lit = Uint16Array.from({ length: 1001 }, (_, index) => index + 1);
  assert.deepEqual(spreadOf(lit), { low: 101, high: 999, max: 1001 });
  assert.deepEqual(spreadOf([...new Uint16Array(50_000), ...lit]), spreadOf(lit));
  assert.deepEqual(spreadOf(new Uint16Array(4)), { low: 0, high: 8, max: 0 });
});

test("a 16-bit channel without a range in the file shows the range its pixels use", () => {
  const view = channelView(dapi, 0, undefined, { low: 100, high: 3000, max: 4000 }, 65_535);
  assert.deepEqual(view.range, [100, 3000]);
  assert.equal(view.top, 5000);
  assert.deepEqual(view.color, [0, 0, 255]);
  assert.deepEqual(channelView(dapi, 0, undefined, undefined, 65_535).range, [0, 65_535]);
});

test("the range of the file wins over the measured one and the person's own over both", () => {
  const inFile = { ...dapi, window: [5, 9000] } as const;
  const spread = { low: 100, high: 3000, max: 4000 };
  assert.deepEqual(channelView(inFile, 0, undefined, spread, 65_535).range, [5, 9000]);
  assert.equal(channelView(inFile, 0, undefined, spread, 65_535).top, 9000);
  const own = channelView(inFile, 0, { range: [1, 20], visible: false }, spread, 65_535);
  assert.deepEqual(own.range, [1, 20]);
  assert.deepEqual(displayOf([own]), [{ visible: false, color: [0, 0, 255], contrast: [1, 20] }]);
});

test("a single 8-bit channel keeps its full range and a channel without a color is white", () => {
  const view = channelView(
    { ...dapi, color: null },
    0,
    undefined,
    { low: 9, high: 80, max: 90 },
    255,
  );
  assert.deepEqual([view.range, view.top, view.color], [[0, 255], 255, [255, 255, 255]]);
});

test("one of several 8-bit stains shows the range its pixels use", () => {
  const spread = { low: 3, high: 86, max: 220 };
  assert.deepEqual(channelView(dapi, 0, undefined, spread, 255, 4).range, [3, 86]);
  assert.equal(channelView(dapi, 0, undefined, spread, 255, 4).top, 172);
});

test("of more than 10 stains only the first 4 start shown and a choice wins over that", () => {
  const visible = (index: number, count: number, choice?: { visible: boolean }) =>
    channelView(dapi, index, choice, undefined, 255, count).visible;
  assert.deepEqual([visible(9, 10), visible(3, 22), visible(4, 22)], [true, true, false]);
  assert.equal(visible(20, 22, { visible: true }), true);
});

test("an added stain takes the first color no shown stain has", () => {
  const blue = [0, 0, 255] as const;
  const green = [0, 255, 0] as const;
  assert.deepEqual(freeColor([blue, green], blue, [blue]), green);
  assert.deepEqual(freeColor([blue, green], green, [blue]), green);
  assert.deepEqual(freeColor([blue, green], blue, [blue, green]), blue);
});

test("damaged stored choices are dropped and only the last 20 slides are kept", () => {
  assert.deepEqual(parseKept("not json"), {});
  assert.deepEqual(parseKept('{"a":[{"visible":"no","color":[1,2],"range":[9,3]}],"b":4}'), {
    a: [{}],
  });
  let kept = {};
  for (let slide = 0; slide < 25; slide += 1) {
    kept = withChoices(kept, `slide-${slide}`, [{ visible: false }]);
  }
  assert.equal(Object.keys(kept).length, 20);
  assert.equal("slide-4" in kept, false);
  assert.equal("slide-24" in withChoices(kept, "slide-24", null), false);
});

test("contrast keys step by 10 and stop at 50 and 200", () => {
  assert.equal(contrastAfterKey("contrastup", 195), 200);
  assert.equal(contrastAfterKey("contrastdown", 55), 50);
  assert.equal(contrastAfterKey("contrastreset", 160), 100);
  assert.equal(contrastAfterKey("brightup", 160), 160);
});

test("a task lock wins over the person's own light, for each part alone", () => {
  const own = { brightness: 80, contrast: 130 };
  assert.deepEqual(lookOf(own, undefined), own);
  assert.deepEqual(lookOf(own, { contrast: 110, reason: "Same for all" }), {
    brightness: 80,
    contrast: 110,
    locked: { brightness: false, contrast: true, reason: "Same for all" },
  });
});
