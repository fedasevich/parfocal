import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Camera,
  digitalLabel,
  effectiveMagnification,
  formatLength,
  isDigital,
  knownSpacing,
  magnificationReadout,
  micronsPerDevicePixel,
  micronsPerScreenPixel,
  micronsToSlideLength,
  micronsToSlidePoint,
  nearestObjectivePreset,
  niceScaleBarMicrons,
  objectivePresets,
  scaleBar,
  scanObjective,
  slideLengthToMicrons,
  slidePointToMicrons,
  zoomForMagnification,
} from "../src/index.ts";

const _rect = { left: 100, top: 50, width: 800, height: 600 };
const _camera: Camera = { x: 12_000, y: 8_000, zoom: -2 };

const slides = [
  { name: "a 40x scan at 0.25", micronsPerPixel: 0.25, objective: 40 },
  { name: "a 20x scan at 0.499", micronsPerPixel: 0.499, objective: 20 },
  { name: "a 40x scan at 0.2263", micronsPerPixel: 0.2263, objective: 40 },
] as const;

const unknownSpacings = [null, undefined, 0, -0.25, Number.NaN, Number.POSITIVE_INFINITY];

function near(actual: number | null, expected: number, tolerance = 1e-9) {
  assert.notEqual(actual, null);
  assert.ok(
    Math.abs((actual ?? Number.NaN) - expected) <= tolerance,
    `${actual} is not within ${tolerance} of ${expected}`,
  );
}

for (const { name, micronsPerPixel } of slides) {
  test(`level-0 pixels and microns convert both ways on ${name}`, () => {
    near(slideLengthToMicrons(1000, micronsPerPixel), 1000 * micronsPerPixel);
    near(
      micronsToSlideLength(slideLengthToMicrons(1000, micronsPerPixel) ?? 0, micronsPerPixel),
      1000,
    );
    const point = { x: 1234.5, y: 678.25 };
    const microns = slidePointToMicrons(point, micronsPerPixel);
    near(microns?.x ?? null, point.x * micronsPerPixel);
    near(microns?.y ?? null, point.y * micronsPerPixel);
    const back = micronsToSlidePoint(microns ?? { x: 0, y: 0 }, micronsPerPixel);
    near(back?.x ?? null, point.x);
    near(back?.y ?? null, point.y);
  });

  test(`the microns under one screen pixel follow the zoom on ${name}`, () => {
    near(micronsPerScreenPixel(0, micronsPerPixel), micronsPerPixel);
    near(micronsPerScreenPixel(-3, micronsPerPixel), micronsPerPixel * 8);
    near(micronsPerScreenPixel(2, micronsPerPixel), micronsPerPixel / 4);
    near(micronsPerDevicePixel(0, micronsPerPixel, 2), micronsPerPixel / 2);
    near(micronsPerDevicePixel(0, micronsPerPixel, 0), micronsPerPixel);
  });

  test(`the magnification at a zoom is ten microns over the microns per screen pixel on ${name}`, () => {
    for (const zoom of [-6, -2, 0, 1.5, 3]) {
      near(effectiveMagnification(zoom, micronsPerPixel), 10 / (micronsPerPixel / 2 ** zoom), 1e-9);
    }
  });
}

test("the scan objective comes from the microns per pixel", () => {
  for (const { micronsPerPixel, objective } of slides) {
    assert.equal(scanObjective(micronsPerPixel), objective);
  }
  assert.equal(scanObjective(0.5), 20);
  assert.equal(scanObjective(1), 10);
  assert.equal(scanObjective(2), 5);
});

test("a declared objective wins over the one derived from the spacing", () => {
  assert.equal(scanObjective(0.25, 20), 20);
  assert.equal(scanObjective(0.25, null), 40);
  assert.equal(scanObjective(null, 40), 40);
  assert.equal(scanObjective(0.25, Number.POSITIVE_INFINITY), null);
});

test("a spacing far from every objective gives no objective instead of the nearest one", () => {
  assert.equal(scanObjective(100), null);
  assert.equal(scanObjective(0.05), null);
  assert.equal(nearestObjectivePreset(0.1), 1.25);
});

for (const micronsPerPixel of unknownSpacings) {
  test(`an unknown spacing of ${String(micronsPerPixel)} gives no objective, no magnification and no digital label`, () => {
    assert.equal(knownSpacing(micronsPerPixel), null);
    assert.equal(scanObjective(micronsPerPixel), null);
    assert.equal(effectiveMagnification(2, micronsPerPixel), null);
    assert.equal(slideLengthToMicrons(10, micronsPerPixel), null);
    assert.equal(micronsToSlideLength(10, micronsPerPixel), null);
    assert.equal(slidePointToMicrons({ x: 1, y: 2 }, micronsPerPixel), null);
    assert.equal(micronsPerScreenPixel(0, micronsPerPixel), null);
    assert.equal(scaleBar({ zoom: 0, micronsPerPixel, maxWidthPx: 120 }), null);
    assert.deepEqual(magnificationReadout(5, micronsPerPixel), {
      magnification: null,
      scanObjective: null,
      nearestPreset: null,
      digital: false,
    });
  });
}

test("the digital label starts above the scan objective and not on it", () => {
  assert.equal(digitalLabel, "digital");
  for (const { micronsPerPixel, objective } of slides) {
    const onObjective = magnificationReadout(
      zoomForMagnification(micronsPerPixel, objective),
      micronsPerPixel,
    );
    assert.equal(onObjective.scanObjective, objective);
    assert.equal(onObjective.digital, false, `${objective}x on ${micronsPerPixel}`);
    near(onObjective.magnification, objective, 1e-9);

    const above = magnificationReadout(
      zoomForMagnification(micronsPerPixel, objective * 1.01),
      micronsPerPixel,
    );
    assert.equal(above.digital, true, `1% above ${objective}x on ${micronsPerPixel}`);

    const zoomedOut = magnificationReadout(
      zoomForMagnification(micronsPerPixel, objective / 4),
      micronsPerPixel,
    );
    assert.equal(zoomedOut.digital, false);
  }
});

test("every objective preset up to the scan objective is not digital", () => {
  for (const { micronsPerPixel, objective } of slides) {
    for (const preset of objectivePresets) {
      const readout = magnificationReadout(
        zoomForMagnification(micronsPerPixel, preset),
        micronsPerPixel,
      );
      assert.equal(readout.digital, preset > objective, `${preset}x on ${micronsPerPixel}`);
      assert.equal(readout.nearestPreset, preset);
    }
  }
});

test("at 42x a slide at 0.2263 is digital by the objective rule although it is below its native 44x", () => {
  const readout = magnificationReadout(zoomForMagnification(0.2263, 42), 0.2263);
  assert.equal(readout.scanObjective, 40);
  assert.equal(readout.digital, true);
  near(effectiveMagnification(0, 0.2263), 44.19, 0.01);
});

test("a declared objective moves the digital threshold", () => {
  const zoom = zoomForMagnification(0.25, 30);
  assert.equal(magnificationReadout(zoom, 0.25).digital, false);
  assert.equal(magnificationReadout(zoom, 0.25, 20).digital, true);
});

test("isDigital needs both a magnification and an objective", () => {
  assert.equal(isDigital(null, 40), false);
  assert.equal(isDigital(80, null), false);
  assert.equal(isDigital(40.001, 40), true);
  assert.equal(isDigital(40, 40), false);
});

test("lengths read in microns below a millimetre and in millimetres from 1000 microns", () => {
  assert.equal(formatLength(10), "10 µm");
  assert.equal(formatLength(500), "500 µm");
  assert.equal(formatLength(1000), "1 mm");
  assert.equal(formatLength(2000), "2 mm");
  assert.equal(formatLength(5000), "5 mm");
});

test("the scale bar picks the longest nice length that fits the width", () => {
  const bar = scaleBar({ zoom: 0, micronsPerPixel: 0.25, maxWidthPx: 120 });
  assert.equal(bar?.microns, 20);
  near(bar?.widthPx ?? null, 80);
  assert.equal(bar?.label, "20 µm");
  assert.equal(scaleBar({ zoom: -6, micronsPerPixel: 0.25, maxWidthPx: 120 })?.label, "1 mm");
});

test("the scale bar width equals its microns over the microns per screen pixel at every zoom", () => {
  for (const { micronsPerPixel } of slides) {
    for (let zoom = -10; zoom <= 4; zoom += 0.25) {
      const bar = scaleBar({ zoom, micronsPerPixel, maxWidthPx: 150 });
      assert.ok(bar);
      const perPixel = micronsPerScreenPixel(zoom, micronsPerPixel);
      near(bar.widthPx, bar.microns / (perPixel ?? Number.NaN), 1e-9);
      assert.ok(niceScaleBarMicrons.includes(bar.microns));
      if (
        bar.microns > (niceScaleBarMicrons[0] ?? 0) &&
        bar.microns < (niceScaleBarMicrons.at(-1) ?? 0)
      ) {
        assert.ok(bar.widthPx <= 150);
        const next = niceScaleBarMicrons[niceScaleBarMicrons.indexOf(bar.microns) + 1] ?? 0;
        assert.ok(next / (perPixel ?? 1) > 150, `a longer bar would still fit at zoom ${zoom}`);
      }
    }
  }
});

test("at the viewer's 96 pixel width a 0.25 slide picks one nice length per zoom", () => {
  const expected: ReadonlyArray<readonly [number, string]> = [
    [2, "10 µm"],
    [1, "10 µm"],
    [0, "20 µm"],
    [-1, "20 µm"],
    [-2, "50 µm"],
    [-3, "100 µm"],
    [-4, "200 µm"],
    [-5, "500 µm"],
    [-6, "1 mm"],
    [-7, "2 mm"],
    [-8, "5 mm"],
    [-9, "5 mm"],
    [-12, "5 mm"],
  ];
  for (const [zoom, label] of expected) {
    assert.equal(
      scaleBar({ zoom, micronsPerPixel: 0.25, maxWidthPx: 96 })?.label,
      label,
      `zoom ${zoom}`,
    );
  }
});

test("zooming out never shortens the bar and every length from 10 µm to 5 mm is shown on the way", () => {
  for (const { micronsPerPixel } of slides) {
    const seen = new Set<number>();
    let previous = 0;
    for (let zoom = 4; zoom >= -14; zoom -= 0.125) {
      const bar = scaleBar({ zoom, micronsPerPixel, maxWidthPx: 96 });
      assert.ok(bar);
      assert.ok(bar.microns >= previous, `zoom ${zoom} on ${micronsPerPixel}`);
      previous = bar.microns;
      seen.add(bar.microns);
      assert.equal(bar.label.endsWith(" mm"), bar.microns >= 1000);
    }
    assert.deepEqual([...seen], [...niceScaleBarMicrons]);
  }
});

test("a bar that cannot fit falls back to the shortest length with its true width", () => {
  const bar = scaleBar({ zoom: 4, micronsPerPixel: 0.499, maxWidthPx: 100 });
  assert.equal(bar?.microns, 10);
  assert.ok((bar?.widthPx ?? 0) > 100);
  assert.equal(scaleBar({ zoom: 0, micronsPerPixel: 0.25, maxWidthPx: 0 }), null);
  assert.equal(scaleBar({ zoom: 0, micronsPerPixel: 0.25, maxWidthPx: 100, choices: [] }), null);
});
