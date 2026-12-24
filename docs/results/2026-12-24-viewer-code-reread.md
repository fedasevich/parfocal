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

The times in rows 5 and 6 come from Node on the same Mac, not from the browser. They are means of 40 runs and the median of 3 runs.

## Parts

| Part | Scope | State |
| --- | --- | --- |
| 1 | Drawing core: `viv`, `engine`, `camera`, `memory`, `workers` | read, this file |
| 2 | Input | not started |
| 3 | Pixel sources and decoding | not started |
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
