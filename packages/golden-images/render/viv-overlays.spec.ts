import { fileURLToPath } from "node:url";
import {
  defaultHeatmapOpacity,
  type HeatmapColormap,
  type OverlayKind,
  overlayStack,
} from "@parfocal/viewer-engine";
import { expect, type Page, test } from "@playwright/test";
import type { ViteDevServer } from "vite";
import type {
  LabelReport,
  OverlayChange,
  OverlayHarness,
  OverlayRenderRequest,
  OverlayRenderResult,
  ResourceWatch,
} from "../harness/viv/overlay-protocol.ts";
import { overlayHarnessGlobal } from "../harness/viv/overlay-protocol.ts";
import { checkGolden, compareFrames, EXACT, type Frame, type Tolerance } from "../src/index.ts";
import { assertSwiftShader, captureScreenshot } from "../src/playwright.ts";
import { fixtureAvailability, fixtureUrl, harnessUrl, startVivHarness } from "./viv-harness.ts";
import {
  cmu1MicronsPerPixel,
  cmu1TissueCentre,
  translucentOutlineGolden,
  translucentOutlineKinds,
  translucentOutlineOpacity,
  wholeShapesGolden,
} from "./viv-scenes.ts";

const overlayTolerance: Tolerance = {
  maxChannelDelta: 4,
  maxDifferingFraction: 0.001,
  maxMeanChannelError: 0.5,
};

const minimumChangedFraction = 0.003;

const goldenDirectory = fileURLToPath(new URL("../goldens", import.meta.url));
const availability = fixtureAvailability("CMU-1.svs");

test.describe.configure({ mode: "serial", timeout: 180_000 });

let server: ViteDevServer | null = null;

test.beforeAll(async () => {
  if (availability.status === "missing" && availability.required) {
    throw new Error(availability.message);
  }
  if (availability.status === "ready") server = await startVivHarness();
});

test.afterAll(async () => {
  await server?.close();
  server = null;
});

test.beforeEach(async ({ page }) => {
  test.skip(
    availability.status === "missing",
    availability.status === "missing" ? availability.message : "",
  );
  if (server === null) throw new Error("The Viv harness server did not start");
  await page.goto(`${harnessUrl(server)}overlays.html`);
  await page.waitForFunction((name) => name in globalThis, overlayHarnessGlobal, {
    timeout: 60_000,
  });
  await assertSwiftShader(page);
});

type RenderOptions = Partial<
  Pick<OverlayRenderRequest, "registration" | "reverse" | "heatmap" | "wholeShapes">
>;

function request(
  layers: readonly OverlayKind[],
  options: RenderOptions = {},
): OverlayRenderRequest {
  return {
    url: fixtureUrl("CMU-1.svs"),
    formatId: "aperio-svs",
    layers,
    registration: options.registration ?? "before-mount",
    reverse: options.reverse ?? false,
    ...(options.heatmap === undefined ? {} : { heatmap: options.heatmap }),
    ...(options.wholeShapes === undefined ? {} : { wholeShapes: options.wholeShapes }),
    viewport: { width: 400, height: 300 },
    centre: cmu1TissueCentre,
    magnification: 10,
    micronsPerPixel: cmu1MicronsPerPixel,
  };
}

async function capture(page: Page): Promise<Frame> {
  return captureScreenshot(page.locator("#viewer canvas"));
}

async function render(
  page: Page,
  layers: readonly OverlayKind[],
  options: RenderOptions = {},
): Promise<{ readonly result: OverlayRenderResult; readonly frame: Frame }> {
  const result = await page.evaluate(
    async ({ name, scene }) => {
      const harness = (globalThis as unknown as Record<string, OverlayHarness>)[name];
      if (harness === undefined) throw new Error("The overlay harness did not load");
      return harness.render(scene);
    },
    { name: overlayHarnessGlobal, scene: request(layers, options) },
  );
  return { result, frame: await capture(page) };
}

async function change(page: Page, operation: OverlayChange): Promise<Frame> {
  await page.evaluate(
    async ({ name, operation: next }) => {
      const harness = (globalThis as unknown as Record<string, OverlayHarness>)[name];
      if (harness === undefined) throw new Error("The overlay harness did not load");
      return harness.change(next);
    },
    { name: overlayHarnessGlobal, operation },
  );
  return capture(page);
}

async function inHarness<Result>(page: Page, call: string, argument?: string): Promise<Result> {
  return page.evaluate(
    ({ name, method, value }) => {
      const harness = (globalThis as unknown as Record<string, Record<string, unknown>>)[name];
      const run = harness?.[method];
      if (typeof run !== "function") throw new Error(`The overlay harness has no ${method}`);
      return run.call(harness, value) as Result;
    },
    { name: overlayHarnessGlobal, method: call, value: argument },
  );
}

async function labelReport(page: Page): Promise<LabelReport> {
  return inHarness<LabelReport>(page, "labels");
}

function changedFraction(frame: Frame, base: Frame): number {
  return compareFrames(frame, base, EXACT).differingFraction;
}

function expectSame(actual: Frame, expected: Frame, label: string): void {
  const comparison = compareFrames(actual, expected, EXACT);
  expect(comparison.differingPixels, label).toBe(0);
}

async function baseFrame(page: Page): Promise<Frame> {
  const { result, frame } = await render(page, []);
  expect(result.errors).toEqual([]);
  return frame;
}

for (const kind of overlayStack) {
  test(`the ${kind} layer matches its golden image over CMU-1.svs`, async ({ page }, testInfo) => {
    const base = await baseFrame(page);
    const { result, frame } = await render(page, [kind]);
    expect(result.errors).toEqual([]);
    expect(result.layerIds).toEqual([kind]);
    expect(changedFraction(frame, base)).toBeGreaterThan(minimumChangedFraction);
    const outcome = checkGolden(frame, {
      name: `viv-overlay-${kind}`,
      format: "svs-jpeg",
      tolerance: overlayTolerance,
      goldenDirectory,
      outputDirectory: testInfo.outputDir,
    });
    if (outcome.status === "mismatched") throw new Error(outcome.message);
  });
}

test("all eight layers stacked match their golden image", async ({ page }, testInfo) => {
  const { result, frame } = await render(page, overlayStack);
  expect(result.errors).toEqual([]);
  const outcome = checkGolden(frame, {
    name: "viv-overlay-stack",
    format: "svs-jpeg",
    tolerance: overlayTolerance,
    goldenDirectory,
    outputDirectory: testInfo.outputDir,
  });
  if (outcome.status === "mismatched") throw new Error(outcome.message);
});

test("translucent outlines match their golden image and are lighter than opaque ones", async ({
  page,
}, testInfo) => {
  const base = await baseFrame(page);
  const { result, frame: opaque } = await render(page, translucentOutlineKinds);
  expect(result.errors).toEqual([]);
  let frame = opaque;
  for (const id of translucentOutlineKinds) {
    frame = await change(page, { kind: "opacity", id, opacity: translucentOutlineOpacity });
  }
  expect(changedFraction(frame, base)).toBeGreaterThan(minimumChangedFraction);
  expect(changedFraction(frame, opaque)).toBeGreaterThan(minimumChangedFraction);
  const outcome = checkGolden(frame, {
    name: translucentOutlineGolden,
    format: "svs-jpeg",
    tolerance: overlayTolerance,
    goldenDirectory,
    outputDirectory: testInfo.outputDir,
  });
  if (outcome.status === "mismatched") throw new Error(outcome.message);
});

test("a ring and a region of two parts with a hole match their golden image", async ({
  page,
}, testInfo) => {
  const base = await baseFrame(page);
  const { result, frame } = await render(page, [], { wholeShapes: true });
  expect(result.errors).toEqual([]);
  expect(changedFraction(frame, base)).toBeGreaterThan(minimumChangedFraction);
  const same = (x: number, y: number) => {
    const at = (y * frame.width + x) * 4;
    return [0, 1, 2].every((channel) => frame.data[at + channel] === base.data[at + channel]);
  };
  const inHoles = [
    [100, 116],
    [122, 140],
    [270, 70],
    [255, 225],
  ] as const;
  const inShapes = [
    [44, 140],
    [100, 140],
    [235, 70],
    [345, 130],
    [277, 225],
  ] as const;
  expect(inHoles.map(([x, y]) => same(x, y))).toEqual(inHoles.map(() => true));
  expect(inShapes.map(([x, y]) => same(x, y))).toEqual(inShapes.map(() => false));
  const outcome = checkGolden(frame, {
    name: wholeShapesGolden,
    format: "svs-jpeg",
    tolerance: overlayTolerance,
    goldenDirectory,
    outputDirectory: testInfo.outputDir,
  });
  if (outcome.status === "mismatched") throw new Error(outcome.message);
});

test("registering the stack in reverse, after the slide opened, draws the same frame", async ({
  page,
}) => {
  const { frame: forward } = await render(page, overlayStack);
  const { result, frame: backward } = await render(page, overlayStack, {
    registration: "after-open",
    reverse: true,
  });
  expect(result.errors).toEqual([]);
  expectSame(backward, forward, "reverse and late registration");
});

test("every golden is a different picture of the same slide", async ({ page }) => {
  const base = await baseFrame(page);
  const seen: Frame[] = [];
  for (const kind of overlayStack) {
    const { frame } = await render(page, [kind]);
    for (const other of seen) {
      expect(compareFrames(frame, other, EXACT).differingPixels).toBeGreaterThan(0);
    }
    seen.push(frame);
    expect(changedFraction(frame, base)).toBeGreaterThan(0);
  }
});

test("coverage and heatmap rasters are not flipped", async ({ page }, testInfo) => {
  const { frame } = await render(page, ["coverage"]);
  const base = await baseFrame(page);
  const covered = (top: number, bottom: number, left: number, right: number): number => {
    let changed = 0;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const offset = (y * frame.width + x) * 4;
        if (frame.data[offset + 1] !== base.data[offset + 1]) changed++;
      }
    }
    return changed / ((bottom - top) * (right - left));
  };
  testInfo.annotations.push({ type: "info", description: "L shape: left strip and bottom strip" });
  expect(covered(0, 200, 0, 90)).toBeGreaterThan(0.9);
  expect(covered(230, 300, 0, 400)).toBeGreaterThan(0.9);
  expect(covered(0, 200, 120, 400)).toBeLessThan(0.01);
});

const otherColormaps: readonly HeatmapColormap[] = ["inferno", "turbo"];

for (const colormap of otherColormaps) {
  test(`the ${colormap} heatmap matches its golden image over CMU-1.svs`, async ({
    page,
  }, testInfo) => {
    const base = await baseFrame(page);
    const { result, frame } = await render(page, ["heatmap"], { heatmap: { colormap } });
    expect(result.errors).toEqual([]);
    expect(changedFraction(frame, base)).toBeGreaterThan(minimumChangedFraction);
    const outcome = checkGolden(frame, {
      name: `viv-overlay-heatmap-${colormap}`,
      format: "svs-jpeg",
      tolerance: overlayTolerance,
      goldenDirectory,
      outputDirectory: testInfo.outputDir,
    });
    if (outcome.status === "mismatched") throw new Error(outcome.message);
  });
}

test("the three colormaps draw three different pictures over the same cells", async ({ page }) => {
  const frames: Frame[] = [];
  for (const colormap of ["viridis", ...otherColormaps] as const) {
    const { frame } = await render(page, ["heatmap"], { heatmap: { colormap } });
    frames.push(frame);
  }
  const [viridis, inferno, turbo] = frames;
  if (viridis === undefined || inferno === undefined || turbo === undefined)
    throw new Error("no frames");
  for (const [one, two] of [
    [viridis, inferno],
    [viridis, turbo],
    [inferno, turbo],
  ] as const) {
    expect(changedFraction(one, two)).toBeGreaterThan(minimumChangedFraction);
  }
});

test("a raised threshold matches its golden image and draws only the strong cells", async ({
  page,
}, testInfo) => {
  const base = await baseFrame(page);
  const { frame: low } = await render(page, ["heatmap"]);
  const { result, frame } = await render(page, ["heatmap"], { heatmap: { threshold: 0.6 } });
  expect(result.errors).toEqual([]);
  expect(changedFraction(frame, base)).toBeGreaterThan(minimumChangedFraction);
  expect(changedFraction(frame, base)).toBeLessThan(changedFraction(low, base) / 2);
  const changedIn = (top: number, bottom: number, left: number, right: number): number => {
    let changed = 0;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const offset = (y * frame.width + x) * 4;
        if (frame.data[offset + 1] !== base.data[offset + 1]) changed++;
      }
    }
    return changed / ((bottom - top) * (right - left));
  };
  expect(changedIn(60, 120, 240, 320)).toBeGreaterThan(0.9);
  expect(changedIn(150, 300, 0, 200)).toBe(0);
  const outcome = checkGolden(frame, {
    name: "viv-overlay-heatmap-threshold",
    format: "svs-jpeg",
    tolerance: overlayTolerance,
    goldenDirectory,
    outputDirectory: testInfo.outputDir,
  });
  if (outcome.status === "mismatched") throw new Error(outcome.message);
});

test("a threshold above every cell draws the bare slide", async ({ page }) => {
  const base = await baseFrame(page);
  const { frame } = await render(page, ["heatmap"], { heatmap: { threshold: 1 } });
  expectSame(frame, base, "threshold 1");
});

test("changing the colormap and the threshold on a shown heatmap draws the same frame as a fresh one", async ({
  page,
}) => {
  const { frame: fresh } = await render(page, ["heatmap"], {
    heatmap: { colormap: "turbo", threshold: 0.6 },
  });
  await render(page, ["heatmap"]);
  await change(page, { kind: "heatmap", id: "heatmap", look: { colormap: "turbo" } });
  const changed = await change(page, { kind: "heatmap", id: "heatmap", look: { threshold: 0.6 } });
  expectSame(changed, fresh, "live change");
});

test("hiding every layer draws the bare slide and showing them again draws the stack", async ({
  page,
}) => {
  const base = await baseFrame(page);
  const { frame: stack } = await render(page, overlayStack);
  let frame = stack;
  for (const kind of overlayStack) {
    frame = await change(page, { kind: "visible", id: kind, visible: false });
  }
  expectSame(frame, base, "all hidden");
  for (const kind of overlayStack) {
    frame = await change(page, { kind: "visible", id: kind, visible: true });
  }
  expectSame(frame, stack, "all shown again");
});

test("opacity fades a layer between the bare slide and the full layer", async ({ page }) => {
  const base = await baseFrame(page);
  const { frame: full } = await render(page, ["heatmap"]);
  const half = await change(page, { kind: "opacity", id: "heatmap", opacity: 0.5 });
  const none = await change(page, { kind: "opacity", id: "heatmap", opacity: 0 });
  const restored = await change(page, {
    kind: "opacity",
    id: "heatmap",
    opacity: defaultHeatmapOpacity,
  });
  const meanOf = (frame: Frame) =>
    compareFrames(frame, base, { ...EXACT, maxMeanChannelError: 255 }).meanError.reduce(
      (sum, error) => sum + error,
      0,
    );
  expect(meanOf(half)).toBeGreaterThan(meanOf(none));
  expect(meanOf(half)).toBeLessThan(meanOf(full));
  expectSame(none, base, "opacity 0");
  expectSame(restored, full, "opacity back to the default");
});

test("removing a layer frees it and the bare slide is drawn again", async ({ page }) => {
  const base = await baseFrame(page);
  const { result } = await render(page, ["nuclei", "comment-pins"]);
  expect(result.layerIds).toEqual(["nuclei", "comment-pins"]);
  await change(page, { kind: "remove", id: "nuclei" });
  const frame = await change(page, { kind: "remove", id: "comment-pins" });
  expectSame(frame, base, "both removed");
});

test("removing a layer destroys its models and GPU buffers, hiding it does not", async ({
  page,
}) => {
  await render(page, ["nuclei", "heatmap"]);
  const before = await inHarness<ResourceWatch>(page, "watch", "nuclei");
  expect(before.watched).toBeGreaterThan(4);
  expect(before.destroyed).toBe(0);
  await change(page, { kind: "visible", id: "nuclei", visible: false });
  expect(await inHarness<ResourceWatch>(page, "watched")).toEqual(before);
  await change(page, { kind: "visible", id: "nuclei", visible: true });
  await change(page, { kind: "remove", id: "nuclei" });
  const after = await inHarness<ResourceWatch>(page, "watched");
  expect(after.destroyed).toBe(after.watched);
});

test("invalidating a layer rebuilds it and draws the same frame", async ({ page }) => {
  const { frame } = await render(page, overlayStack);
  const again = await change(page, { kind: "invalidate", id: "nuclei" });
  expectSame(again, frame, "after invalidating the nuclei");
});

test("the ID labels sit apart from each other and from every object they name", async ({
  page,
}) => {
  const { result } = await render(page, ["id-labels"]);
  expect(result.errors).toEqual([]);
  const { boxes, anchors, hidden, viewport } = await labelReport(page);
  expect(boxes.length).toBeGreaterThanOrEqual(anchors.length - 2);
  expect(hidden.length + boxes.length).toBe(anchors.length);
  for (let one = 0; one < boxes.length; one++) {
    const a = boxes[one];
    if (a === undefined) throw new Error("no box");
    expect(a.left).toBeGreaterThanOrEqual(0);
    expect(a.top).toBeGreaterThanOrEqual(0);
    expect(a.right).toBeLessThanOrEqual(viewport.width);
    expect(a.bottom).toBeLessThanOrEqual(viewport.height);
    for (const anchor of anchors) {
      const covers =
        anchor.x > a.left && anchor.x < a.right && anchor.y > a.top && anchor.y < a.bottom;
      expect(covers, `${a.id} covers ${anchor.id}`).toBe(false);
    }
    for (let two = one + 1; two < boxes.length; two++) {
      const b = boxes[two];
      if (b === undefined) throw new Error("no box");
      const apart =
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
      expect(apart, `${a.id} and ${b.id}`).toBe(true);
    }
  }
});

test("the ID labels draw on the slide, hide with their layer and come back", async ({ page }) => {
  const base = await baseFrame(page);
  const { frame } = await render(page, ["id-labels"]);
  expect(changedFraction(frame, base)).toBeGreaterThan(0.002);
  const off = await change(page, { kind: "visible", id: "id-labels", visible: false });
  expectSame(off, base, "labels off");
  const on = await change(page, { kind: "visible", id: "id-labels", visible: true });
  expectSame(on, frame, "labels on");
});
