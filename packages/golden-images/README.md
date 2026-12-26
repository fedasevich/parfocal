# Golden images

Golden-image rendering checks for TEST-005 (golden-image rendering tests). A test renders a slide view to a canvas, captures the frame, checks that it is not empty and compares it with a stored PNG under the tolerance of the slide's format. The comparison method is in [ADR 0101](../../docs/adr/0101-golden-image-comparison.md).

## Commands

```
pnpm --filter @parfocal/golden-images test           # unit tests of the comparison, no browser
pnpm --filter @parfocal/golden-images test:browser   # the golden suite in headless Chrome on SwiftShader
pnpm golden:update                                   # rewrite every golden image from the current renderer
```

`pnpm test:browser` at the root runs this suite and the latency-proxy perf suite, as the `browser` CI job does.

## Regenerating golden images

1. Make the rendering change and run `pnpm --filter @parfocal/golden-images test:browser`. A failing scene writes `<scene>.actual.png` and `<scene>.diff.png` into `test-results/`. Magenta pixels in the diff differ by more than the format's per-channel limit.
2. If the change is intended, run `pnpm golden:update`. It refuses to write a frame that fails the empty-frame check.
3. Open the changed files in `goldens/` and look at them before committing. A golden is only as good as the review of its first version.
4. Run the suite again without `GOLDEN_UPDATE` and commit the PNGs with the change that caused them, and say why in the commit message.

Goldens that hold text (`viv-overlay-id-labels` and `viv-overlay-stack`) come from the Linux runner, because the host font changes their pixels and they fail on a Mac. Regenerate them with `gh workflow run ci --ref BRANCH -f update_goldens=true` on a pushed branch, then download the `linux-goldens` artifact with `gh run download`. Goldens without text can be written on a Mac or on Linux, because the suite always renders with SwiftShader (`--use-angle=swiftshader --enable-unsafe-swiftshader`) and fails when WebGL runs on anything else. `GOLDEN_MEASURE=1 pnpm --filter @parfocal/golden-images exec playwright test render/measure.spec.ts` prints how far the hardware GPU and a channel-swapped renderer are from the goldens.

## Plugging in a renderer

The suite only needs a page that draws a view and a way to read the frame back.

| Piece | Where |
|---|---|
| A scene: name, slide format and view | `render/scenes.ts` |
| Drawing | Any page. The reference renderer in `src/reference-renderer.ts` draws one RGB tile with WebGL2 |
| Capture | `captureWebglCanvas(page, selector)` reads the WebGL drawing buffer with `readPixels`, which needs `preserveDrawingBuffer: true`. `captureScreenshot(locator)` works for any canvas, WebGPU included, and matched `readPixels` exactly on SwiftShader |
| Empty-frame guard | `assertFrameHasContent(frame)` rejects cleared, uniform and transparent frames before any comparison, which is the failure doc 23 found timing faster than a real frame |
| Comparison | `checkGolden(frame, { name, format, goldenDirectory, outputDirectory })` |

## The Viv route on real slides

`render/viv-cmu1.spec.ts` starts a Vite server on `harness/viv`, a page that mounts the viewer engine with the Viv route from `@parfocal/viewer-engine/viv` and serves cached fixtures with range requests under `/fixtures/`. Each scene in `render/viv-scenes.ts` names a fixture, a format id and a view (fitted, a magnification at a slide point, or a raw camera). The page waits for the route's `whenIdle()`, and the spec captures the canvas with `captureScreenshot` and calls `checkGolden`. The same spec renders deliberately broken routes (red and blue swapped, YCbCr handed over as RGB, the 4x level read as 2x) and expects each to fail.

The CMU-1.svs scenes need `pnpm fixtures viewer`. They skip when the slide is missing, unless `PARFOCAL_REQUIRE_FIXTURES` names the `viewer` group, as the `browser` CI job does. `GOLDEN_MEASURE=1 pnpm --filter @parfocal/golden-images exec playwright test render/viv-measure.spec.ts` prints the measurement table of the [Viv route result](../../docs/results/2026-10-23-viv-route-goldens.md). Each further slide format gets its own scenes and goldens, and the tolerance comes from `FORMAT_CODECS` and `CODEC_TOLERANCES` in `src/tolerances.ts`.

## JPEG 2000 and generic TIFF scenes

`render/viv-jpeg2000.spec.ts` and `render/viv-generic-tiff.spec.ts` have their own scene lists, so the swap, YCbCr and native-decoder checks that loop over `VIV_SCENES` do not pick them up. Their goldens are `viv-cmu-1-jp2k-33005-svs-10x`, `viv-jp2k-33003-1-svs-fit`, `viv-synthetic-jp2k-damaged-fit`, `viv-cmu-1-tiff-10x`, `viv-synthetic-jpeg-tiff-fit`, `viv-synthetic-sparse-tiff-fit` and `viv-synthetic-grey-tiff-fit`. The three that open a slide from the `formats` fixture group skip without it. The synthetic ones are served from `packages/test-fixtures/synthetic` by the same `/fixtures/` route. The damaged slide shows two flat grey tiles (160 of 255) and the sparse slide shows white glass for its absent tiles. The grey slide has one 8-bit sample, which the route draws through its channel levels as one white channel, and the spec also checks two flat marks against their stored grey value. Regenerate only these with `GOLDEN_UPDATE=1 pnpm --filter @parfocal/golden-images exec playwright test render/viv-jpeg2000.spec.ts render/viv-generic-tiff.spec.ts`, never with `pnpm golden:update`.

## Ventana BIF scenes

`render/viv-bif.spec.ts` opens `OS-1.bif` (fixture group `big`) as `ventana-bif` with the sidecar in `packages/test-fixtures/reference-tiles/OS-1.bif/tile-index.json`, which a scene passes through its optional `index`. Its goldens are `viv-os-1-bif-fit` and `viv-os-1-bif-frame-corner-40x`, a view centred where four camera frames meet in tissue. The same scenes with the stitching removed must fail both goldens. Regenerate only these with `GOLDEN_UPDATE=1 pnpm --filter @parfocal/golden-images exec playwright test render/viv-bif.spec.ts -g "matches its golden"`.

## Overlay layers over CMU-1.svs

`render/viv-overlays.spec.ts` uses a second page of the same Vite root, `harness/viv/overlays.html` with `overlays.ts`, a 400 x 300 viewer at the 10x tissue view. The synthetic layers are in `harness/viv/overlay-fixtures.ts`. There is one golden for each overlay kind (`viv-overlay-<kind>.png`) and one for all seven stacked (`viv-overlay-stack.png`), compared with a stricter tolerance than the slide's JPEG row because a pin is under 0.5% of a frame. The spec also checks that hiding every layer draws the bare slide byte for byte, that registration order and timing do not change the picture, that opacity fades between the two, and that removing a layer destroys its GPU resources. Regenerate only these goldens with `GOLDEN_UPDATE=1 pnpm --filter @parfocal/golden-images exec playwright test render/viv-overlays.spec.ts`, never with `pnpm golden:update`, which rewrites the slide goldens too. [ADR 0108](../../docs/adr/0108-overlay-layers-as-typed-data-over-deck-gl.md) has the design.

## Digital zoom and GPU loss

`render/viv-interpolation.spec.ts` tests the finest level sampling rule of [ADR 0112](../../docs/adr/0112-finest-level-sampling-and-webgl-context-recovery.md). Its page is `harness/viv/synthetic.html`, a procedural 2048 x 1536 slide (`harness/viv/synthetic-source.ts`) with hash noise at the finest level and black and white tiles at the coarser ones. The spec computes the expected colour of every screen pixel from the camera, so a blend, a seam or a one texel shift at a tile border fails, and checks that coarser levels draw only pure black and white. On CMU-1.svs it adds the goldens `viv-cmu-1-svs-80x` and `viv-cmu-1-svs-tile-corner-4x` and checks that every 4 x 4 block of the corner scene is one colour. A route with `interpolation: "linear"` (the breakage `linear-everywhere`) must fail all of them. The CMU-1.svs tests need `pnpm fixtures viewer`.

Regenerate only the three digital zoom goldens, never with `pnpm golden:update`, with `GOLDEN_UPDATE=1 pnpm --filter @parfocal/golden-images exec playwright test render/viv-cmu1.spec.ts -g "viv-cmu-1-svs-40x matches"` and `GOLDEN_UPDATE=1 pnpm --filter @parfocal/golden-images exec playwright test render/viv-interpolation.spec.ts -g "matches its golden"`.

`render/viv-gpu-loss.spec.ts` uses `harness/viv/gpu-loss.html` to lose and restore the WebGL context with `WEBGL_lose_context` and checks that the same frame, camera, slide and overlay come back with one live Deck, and that an impossible recovery ends in one `GpuUnrecoverableError`.

## Slide brightness

`render/viv-brightness.spec.ts` renders the synthetic slide at 2x with the human annotation fixture at 100, 20, 60 and 140 percent slide brightness. Pixels the overlay does not touch must equal the 100 percent pixel times the factor within 1, and opaque outline pixels must keep their exact class colour. A CSS filter on the viewer must fail the outline check. Contrast at 50, 150 and 200 percent and both together are checked the same way, and so is the copy that the saved picture is made from. It needs no fixture download. [ADR 0195](../../docs/adr/0195-slide-brightness-as-a-slide-layer-tint.md) has the design.

## Outline display modes

`render/viv-outline-modes.spec.ts` draws 28 typed nuclei, four classes in rows and seven calibrated probabilities in columns, over the synthetic slide in each outline mode from `outlineModeOverlays` in the viewer engine. Each mode has a golden (`viv-outline-fade`, `viv-outline-mark-unsure`, `viv-outline-bands`). The spec also checks that the three pictures differ, that fade and bands draw the surest column more than twice as strongly as the most doubtful one in every class, and that only mark unsure draws pure white pixels. It needs no fixture download. Regenerate only these with `GOLDEN_UPDATE=1 pnpm --filter @parfocal/golden-images exec playwright test render/viv-outline-modes.spec.ts`.

## Tolerances

A pixel differs when any of R, G or B is further than `maxChannelDelta` from the golden. A frame passes when no more than `maxDifferingFraction` of its pixels differ and the mean error of every channel stays under `maxMeanChannelError`.

| Codec | Max channel delta | Differing pixels allowed | Mean error per channel | Formats |
|---|---|---|---|---|
| lossless | 2 | 0.1% | 0.25 | synthetic tiles, OME-TIFF, OME-Zarr, Huron uncompressed |
| jpeg | 4 | 0.5% | 1.0 | SVS JPEG, NDPI, MRXS, SCN, BIF, Philips TIFF, generic JPEG TIFF, CAMELYON16 TIFF |
| jpeg2000 | 6 | 1% | 1.5 | SVS JPEG 2000 |

These are starting values chosen before a real decoder exists. The lossless row is wider than the measured SwiftShader noise, which was zero, so it absorbs a backend change of 1 level ([result](../../docs/results/2026-10-23-golden-image-tolerances.md)). The Viv route drew CMU-1.svs identically on every SwiftShader run, Metal stayed inside the jpeg row, and a swap or an unconverted YCbCr frame failed it by 4 to 94 times the mean error it allows, so the jpeg row stays as it is ([result](../../docs/results/2026-10-23-viv-route-goldens.md)). The jpeg2000 row is unchanged now that VIEW-011 (SVS JPEG 2000) decodes real slides, because the J2K goldens are compared with SwiftShader renders of the same code ([result](../../docs/results/2026-10-26-jpeg-2000-in-the-decode-workers.md)). TODO measure it on a hardware GPU with `GOLDEN_MEASURE=1` before changing it. A swapped R and B channel gives a mean error above 26 on every synthetic scene, so it fails all three rows.
