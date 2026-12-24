# Result: the viewer's own code reread line by line

- Date: 2026-12-24
- Backlog: PILOT-115 (the viewer's own code is reread line by line for performance and UX faults)
- Kind: code review with measurements
- Commit: `a4824899` before, the PILOT-115 fix commits on top of it after
- Environment: MacBook with an Apple M4, macOS 15, Node v26.15.1, Google Chrome 159.0.8154.113 headless through Playwright on SwiftShader, one worker, 1280 by 720 at a device pixel ratio of 1, with the harness pages built by Vite in production mode
- Data: `CMU-1.svs` and synthetic images, no PHI

## Findings

| No. | Severity | Place | What is wrong and how to repeat it | Before | After | What was done |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | medium | `viv/viv-route.ts`, `settled` | A new tile is drawn once at zero opacity and once at the end of its 200 ms fade, so it pops in 200 ms late instead of fading. Open CMU-1 at 10x and list the times of the WebGL draw calls. | 1 frame drawn in the last 200 ms | 7 to 11 frames in three runs | Fixed. The loop redraws while a fade runs. `browser/tile-fade.spec.ts` fails without it. |
| 2 | small | `viv/viv-route.ts`, `viv/tile-fade.ts` | The tile fade ignores reduced motion, while ADR 0187 (motion tokens and a global reduced motion) makes every transition a cut. | 200 ms | 0 ms | Fixed, with a unit test in `test/viv/tile-fade.test.ts`. The setting is read when the route is created. |
| 3 | small | `engine/engine.ts` | The zoom range is cached and only a resize drops it. Move the window to a screen with another pixel ratio and the old maximum zoom stays. | Maximum zoom 4 after moving from ratio 1 to 2 | 3, as ADR 0106 (camera bounds) says | Fixed, with a test in `test/engine.test.ts`. |
| 4 | small | `viv/pixel-slide.ts` | A `tissue.json` request that never answers keeps the slide from opening at all. The web app passes no `tissueUrl` today, so nobody can meet this yet. | Not open after 3 s | Opens fitted to the whole scan after at most 1 s of extra waiting | Fixed, with a test in `test/viv/tissue-delivery.test.ts`. |
| 5 | small | `viv/viv-levels.ts`, `boxDownsampleToInterleaved` | A tile that needs no downsampling still runs the averaging loops. This runs in the decode workers. | 1.07, 4.27 and 17.00 ms for 256, 512 and 1024 px tiles | 0.18, 0.88 and 2.91 ms | Fixed. The output is the same, and the existing pixel tests cover it. |
| 6 | small | `camera/registration.ts`, called by `compare-panes.tsx` | Lining up two slides runs on the main thread after one click. | 54, 127, 222 and 284 ms for 512x256, 512x512, 256x512 and 200x600 px images | not changed | Proposed task: move the search to a worker. Inlining the sampling was tried, was slower (63 to 325 ms) and was taken out. |
| 7 | serious | `pixel-source/tiff/jpeg2000/jpeg2000-decoder.ts`, `decodeBlock` | When the OpenJPEG module cannot be loaded, healthy tissue is drawn as a flat grey tile and the read counts as a success, so nothing asks again. Make the first load fail and read a tile of `synthetic-jp2k-33005.tiff`. | A grey tile | The read is rejected and the next read draws the tissue | Fixed. `test/pixel-source/jpeg2000-load.test.ts` fails without it. Damaged tiles stay grey, as ADR 0111 (JPEG 2000 in the decode workers) says. |
| 8 | medium | `pixel-source/tiff/tiff-source.ts`, `loadOffsets`, and the `DeferredArray` of geotiff | On a TIFF without tile offsets in the index, a tile whose offset could not be read never loads again. Fail the offset table and the single offset, then recover and read the tile again. | Every later read of the tile fails | The next read asks again and succeeds | Fixed in `loadTileOffsets`, with a test in `test/decode/tile-requests.test.ts`. |
| 9 | small | `pixel-source/tiff/tiff-source.ts`, `probeFile` | A network fault during the JPEG probe keeps the slower script decoder until the slide is closed. The picture is right, only slower. | Script decoder for good | The next read probes again, at most three probes in all | Fixed, with two tests in `test/pixel-source/native-jpeg.test.ts`. A decoder error still keeps the script decoder, as ADR 0110 (native JPEG decode and tissue fit) says. |
| 10 | medium | `decode/worker-runtime.ts` | A decode worker whose open failed once fails every later tile it is given, and it is free again first. Two workers, one failed open, ten reads. | 9 of 10 reads fail | 0 of 10 fail | Fixed. The worker opens the slide again for its next read. The test is in `test/decode/worker-failure.test.ts`. |

The times in rows 5 and 6 come from Node on the same Mac, not from the browser. They are means of 40 runs and the median of 3 runs.

## Parts

| Part | Scope | State |
| --- | --- | --- |
| 1 | Drawing core: `viv`, `engine`, `camera`, `memory`, `workers` | read, this file |
| 2 | Input | read, suspicion 5 not tested yet |
| 3 | Pixel sources and decoding | read, suspicions 1, 2, 3 and 4 shown and fixed (findings 7, 8, 9 and 10), 6, 7, 8, 9 and 10 not tested yet |
| 4 | Overlays, nuclei, patches and seen area | not started |
| 5 | Models in the browser: instanseg, learner, sam, access | not started |
| 6 | `apps/web/src/viewer`, first part | not started |
| 7 | `apps/web/src/viewer`, second part | not started |
| 8 | `apps/web/src/viewer`, third part | not started |
| 9 | `apps/web/src/annotations`, first part | not started |
| 10 | `apps/web/src/annotations`, second part | not started |
| 11 | Alternate renderers: custom-webgpu and deck-webgpu | not started |

## Method

Every file below was read whole. Each suspicion was then checked against the decision records and the knowledge files, and against a test, a browser run or a timing. The cost of the tile fade was measured on its own, see the next section.

## What the tile fade costs

Measured after part 1 was merged, with the method of [the large cell set result](2026-12-14-large-cell-set-pan-frames.md): drag pans of 60 mouse moves sent by Playwright, `requestAnimationFrame` times and a `longtask` observer.

- "Before" is the source of `a4824899` and "after" is `978989b5`, both built by Vite in production mode. Three rounds, with the order of the builds swapped each round and a new page for every run.
- Slide `test_001.tif` (1.14 GB), served from this Mac. Headless Chrome on Metal (Apple M4), 1440 by 900, 60 Hz. The load was 3.57 at the start.
- The cells are 38 chunks with 41,952 generated outlines of 14 corners, because the deployed app holds 38 chunks and 41,942 cells at 5x to 38x. They are not the real cell set, and chunks do not load during the pan.
- A pan row is four drags (1,100 px across, 700 px down, and back). The zoom row is 36 wheel notches in, out and in again from 5x.
- Frame times are in ms. "Over 16.7" counts frames above 16.75 ms, since a normal 60 Hz frame reads as 16.7. "CPU a draw" is the main thread time of one Deck draw.

| Case | Build | Median | p95 | Slowest | Over 16.7 | Draws | CPU a draw | Long tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Slide, pan at 5x | before | 16.7 | 16.7 | 16.7 | 0 of 730 | 739 | 1.17 | 0 |
| Slide, pan at 5x | after | 16.7 | 16.7 | 16.7 | 0 of 729 | 746 | 0.96 | 0 |
| Slide, pan at 20x | before | 16.7 | 16.7 | 16.7 | 0 of 729 | 739 | 1.16 | 0 |
| Slide, pan at 20x | after | 16.7 | 16.7 | 16.7 | 0 of 729 | 739 | 1.09 | 0 |
| Slide, zoom | before | 16.7 | 16.7 | 16.7 | 0 of 501 | 618 | 1.15 | 0 |
| Slide, zoom | after | 16.7 | 16.7 | 16.7 | 0 of 571 | 803 | 1.29 | 0 |
| Cells, pan at 5x | before | 16.7 | 16.7 | 16.7 | 0 of 730 | 741 | 1.73 | 0 |
| Cells, pan at 5x | after | 16.7 | 16.7 | 16.7 | 0 of 729 | 748 | 1.80 | 0 |
| Cells, pan at 20x | before | 16.7 | 16.7 | 16.7 | 0 of 737 | 740 | 2.65 | 0 |
| Cells, pan at 20x | after | 16.7 | 16.7 | 16.7 | 0 of 733 | 740 | 2.76 | 0 |
| Cells, zoom | before | 16.7 | 16.7 | 66.7 | 8 of 605 | 721 | 2.32 | 386 |
| Cells, zoom | after | 16.7 | 16.7 | 66.7 | 7 of 604 | 820 | 2.17 | 378 |

A jump to 10x that then settles drew 13 frames in three runs before and 48 after on the slide alone, and 13 before and 42 after with cells. That is about 12 and 10 extra draws for one settled view. After that the loop sleeps as before.

A pan already draws on every mouse move, so the fade adds almost nothing to it. The p95 is the same everywhere and no case drops more frames, so the fade stays as it is.

Headless frame timing does not show GPU time. A machine without a GPU was not measured, and there each extra draw costs more: ADR 0402 (the Viv route draws the slide once per change) gives 57 ms for a draw on software GL, before its fixes.

To repeat it, run `node frame-bench/tile-fade-build.ts before` on the old source and `node frame-bench/tile-fade-build.ts after` on the new one in `packages/viewer-engine`, then `FRAME_BENCH_HEADLESS=1 pnpm exec playwright test -c playwright.frame.config.ts tile-fade-cost`.

## Golden images

The full golden run gave 127 passed, 2 skipped and 3 failed. The same three fail with the same pixel counts on the untouched source of `a4824899` on this Mac, so these fixes did not cause them. No golden was approved or changed.

| Golden | Pixels that differ |
| --- | --- |
| `viv-cmu-1-small-region-converted-zstd-zarr-fit`, `viv-overlay-id-labels` and `viv-huron-1-uncompressed-tif-fit` | 517 (0.108%), 1,200 (0.250%) and 2,148 (1.790%). The log lines were not matched to the names. |

Whether they also fail on Linux CI is `TODO`.

## Checked and found sound

- Region reads on opening: 31 for the fitted view and 25 at 10x, each region read once. Fitting the camera before showing the slide was tried and left both numbers the same, so it was taken out.
- Two slides racing: a superseded open is aborted, rejected and closed.
- Release on dispose: listeners, observers, timers, the parked frame and the GPU context are all let go, and the lifecycle browser tests pass.
- Idle: no frame callbacks in 10 s after the fade change.
- A wheel zoom during a drag restarts the drag, so the pan carries on.
- Level edges: `backingWindow` clamps to the stored level, so rounding never reads outside it.
- Caches: selections, samplers and fades are keyed weakly, answer times are limited to 8 and view history to 50 entries.
- The scale bar can be wider than its limit at the deepest zoom. A unit test asks for that on purpose.

## Suspected, not shown

- After a lost GPU context the cell shaders are not warmed again, so the first cells may stutter. A trace of the first zoom after a forced loss would show it.
- If Deck reports an error before `createVivRoute` returns, `gpuUsable` reads `guard` before it exists. A browser with WebGL switched off would show it.
- Slides with separate channels have no prefetch, so fast pans may show more blurred tiles than on RGB slides. The prefetch spec on an OME-TIFF would show it.
- Tile levels follow CSS pixels, not device pixels, so tiles may look soft on a screen with a pixel ratio of 2. Pictures at ratio 2 against the next finer level would show it, along with the extra tiles it costs.

## Files read

50 files, 6396 lines, all under `packages/viewer-engine/src`.

| File | Lines |
| --- | ---: |
| `camera/camera.ts` | 212 |
| `camera/controller.ts` | 380 |
| `camera/flight.ts` | 93 |
| `camera/linked-views.ts` | 142 |
| `camera/magnification.ts` | 28 |
| `camera/motion-predictor.ts` | 124 |
| `camera/physics.ts` | 96 |
| `camera/profile.ts` | 100 |
| `camera/registration.ts` | 195 |
| `camera/units.ts` | 197 |
| `camera/view-history.ts` | 159 |
| `engine/brightness.ts` | 17 |
| `engine/engine.ts` | 623 |
| `engine/environment.ts` | 31 |
| `engine/guarded-frames.ts` | 94 |
| `engine/interaction-signal.ts` | 136 |
| `engine/renderer-switch.ts` | 77 |
| `engine/scheduling.ts` | 116 |
| `engine/types.ts` | 176 |
| `memory/heap-trend.ts` | 153 |
| `viv/canvas-observers.ts` | 37 |
| `viv/deck-settings.ts` | 123 |
| `viv/deck-sleep.ts` | 151 |
| `viv/dispose-deck.ts` | 61 |
| `viv/draw-once.ts` | 40 |
| `viv/failed-tiles.ts` | 65 |
| `viv/gpu-recovery.ts` | 156 |
| `viv/index.ts` | 162 |
| `viv/interpolation.ts` | 78 |
| `viv/pixel-slide.ts` | 79 |
| `viv/prefetch.ts` | 180 |
| `viv/renderer-routes.ts` | 27 |
| `viv/slide-image-layer.ts` | 45 |
| `viv/slide-overview.ts` | 80 |
| `viv/slide-viewport.ts` | 115 |
| `viv/tile-cover.ts` | 94 |
| `viv/tile-fade.ts` | 81 |
| `viv/tile-wait.ts` | 51 |
| `viv/tissue-box.ts` | 44 |
| `viv/viv-channel-levels.ts` | 335 |
| `viv/viv-levels.ts` | 365 |
| `viv/viv-route.ts` | 685 |
| `viv/webgpu-errors.ts` | 129 |
| `workers/decode.worker.ts` | 3 |
| `workers/echo.worker.ts` | 3 |
| `workers/learner.worker.ts` | 3 |
| `workers/patch.worker.ts` | 3 |
| `workers/render.worker.ts` | 14 |
| `workers/sam.worker.ts` | 35 |
| `workers/triangulate.worker.ts` | 3 |

## Parts 2 and 3: input, pixel sources and decoding

Both parts were read whole on 2026-12-24. The first four suspicions, about one short network fault, were then shown by tests and fixed. They are findings 7, 8, 9 and 10 at the top. The six below keep their numbers and are not tested yet, so they are not findings. The next one to test is number 5, the page style left behind by the compare view.

### Suspected, not shown

The order is the order in which to test them.

5. Leaving the compare view may leave `overscroll-behavior: none` on the page. Two bindings in `dom-input.ts` each save and restore the style of the root element, so disposing them in the order they were made restores the value the first one set. Two bindings on one document, disposed in that order, would show it.
6. The NDPI reader may hold up to 576 MiB of decoded pixels, because each of the six workers has its own cache of 96 MiB. That is the sum of the limits, not a measurement. The heap of each worker after a long pan on a large NDPI slide would show it.
7. `compose` in `ome-zarr-source.ts` reads the chunks of a window one after another when one of them is absent. A window of four chunks through a store with a fixed delay would show whether it takes three or four round trips instead of one.
8. `download` in `range-cache.ts` reads the whole body before it looks at the status, so a server that ignores `Range` and answers 200 would send the whole slide. A fetch that answers 200 with a counted stream would show it.
9. A block refused once with status 403 stays in `refused` until the slide is closed, and later reads in it are not cached. It matters only if the gateway can answer 403 for a reason that passes.
10. `worker.postMessage` clones the whole tile index once for each worker on the main thread. A trace of opening a slide with a large index would show the cost.

### Looks right from the code

- The wheel and pinch listeners are not passive and the wheel rules were left alone, as ADR 0107 (viewer input binding) and the recordings of 2026-12-24 ask.
- Blur, a hidden tab, `pointercancel` and lost capture all end the gesture. A third finger is ignored and the pinch goes on.
- Held arrow keys stop on blur, and their release is handled before the check for a text field in `keys/registry.ts`.
- Downloads are never aborted, on purpose, as ADR 0105 (decode workers behind one byte cache) says.
- The range cache is limited to 100 MiB, late results to 32, and tile buffers are transferred from the workers.
- A worker that crashes rejects its open reads, and `test/decode/worker-failure.test.ts` covers that.
- The shard index of zarrita is dropped after a failed read, so it is asked for again.

### Files read in parts 2 and 3

43 files, 7134 lines, all under `packages/viewer-engine/src`.

| File | Lines |
| --- | ---: |
| `input/detents.ts` | 78 |
| `input/dom-input.ts` | 330 |
| `input/gestures.ts` | 363 |
| `input/keyboard-pan.ts` | 132 |
| `input/touch.ts` | 108 |
| `input/trackpad.ts` | 25 |
| `input/wheel.ts` | 126 |
| `decode/byte-relay.ts` | 81 |
| `decode/decode-pool.ts` | 352 |
| `decode/protocol.ts` | 78 |
| `decode/range-cache.ts` | 375 |
| `decode/worker-reader.ts` | 198 |
| `decode/worker-runtime.ts` | 63 |
| `pixel-source/geometry.ts` | 112 |
| `pixel-source/index.ts` | 68 |
| `pixel-source/ndpi/directory.ts` | 268 |
| `pixel-source/ndpi/jpeg.ts` | 144 |
| `pixel-source/ndpi/ndpi-source.ts` | 646 |
| `pixel-source/overview-levels.ts` | 89 |
| `pixel-source/reader-check.ts` | 442 |
| `pixel-source/registry.ts` | 86 |
| `pixel-source/tiff/argos.ts` | 27 |
| `pixel-source/tiff/directory.ts` | 219 |
| `pixel-source/tiff/frame-stitching.ts` | 134 |
| `pixel-source/tiff/jpeg2000/jpeg2000-decoder.ts` | 70 |
| `pixel-source/tiff/jpeg2000/openjpeg-glue.d.ts` | 29 |
| `pixel-source/tiff/jpeg2000/openjpeg-glue.js` | 3 |
| `pixel-source/tiff/jpeg2000/openjpeg-runtime.ts` | 59 |
| `pixel-source/tiff/jpeg2000/openjpeg-wasm-url.d.ts` | 3 |
| `pixel-source/tiff/jpeg2000/openjpeg-wasm-url.js` | 3 |
| `pixel-source/tiff/jpeg2000/register.ts` | 36 |
| `pixel-source/tiff/leica-scn.ts` | 62 |
| `pixel-source/tiff/native-jpeg.ts` | 239 |
| `pixel-source/tiff/ome-channels.ts` | 58 |
| `pixel-source/tiff/primed-tiff.ts` | 166 |
| `pixel-source/tiff/scale.ts` | 117 |
| `pixel-source/tiff/tiff-source.ts` | 595 |
| `pixel-source/tile-index.ts` | 134 |
| `pixel-source/types.ts` | 246 |
| `pixel-source/url.ts` | 9 |
| `pixel-source/zarr/jpeg-chunk.ts` | 268 |
| `pixel-source/zarr/ome-zarr-source.ts` | 453 |
| `pixel-source/zarr/store.ts` | 40 |
