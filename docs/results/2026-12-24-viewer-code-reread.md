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
| 11 | medium | `input/dom-input.ts`, `bindViewerInput` | After the compare view closes, the page keeps `overscroll-behavior: none`, so the browser's swipe to go back and pull to refresh stay off in the rest of the app until a reload. Bind two panes and dispose them in the order they were made. | `none` left on the page | The page's own value is back | Fixed. The page style is held until the last pane is gone, as ADR 0107 (viewer input binding) says. `test/input/page-style.test.ts` fails without it. |
| 12 | medium | `pixel-source/ndpi/ndpi-source.ts`, `ndpiUnitCacheBytes` | Each of the six decode workers keeps up to 96 MiB of decoded NDPI pixels. Pan about 45,000 px over `CMU-1.ndpi` at 20x and measure the workers. | 425 to 458 MiB in four runs, 470 to 476 MiB after some jumps | 133 to 137 MiB in three runs, 151 MiB after the same jumps | Fixed with a limit of 16 MiB a worker. `browser/ndpi-memory.spec.ts` fails without it. See the section on NDPI memory. |
| 13 | medium | `pixel-source/zarr/ome-zarr-source.ts`, `compose` | A window over several chunks reads them one after another when one of them is absent. Read a window of 16 chunks with one absent and 40 ms added to each answer. | 15 round trips one after another, 651 and 658 ms. 16 when the index does not list the absent chunk, 754 and 772 ms | All together, 62 to 86 ms. 94 to 104 ms without the index | Fixed. `test/pixel-source/zarr-window-waves.test.ts` fails without it. |
| 14 | small | `decode/range-cache.ts`, `fetchSegment` | A server or proxy that ignores `Range` and answers 200 sends the whole slide before the read fails. Our own edge always answers 206. | The whole body is read, 16,000 of 16,000 bytes in the test | 0 bytes read and the body is cancelled | Fixed, with a test in `test/decode/range-cache.test.ts`. |
| 15 | small | `decode/worker-reader.ts`, `postMessage` | Opening a slide copies the whole tile index once for each of the six workers on the main thread. | 7.4, 45.0 and 69.9 ms for `CMU-1.ndpi`, `OS-1.ndpi` and `Hamamatsu-1.ndpi` | 1.4, 9.2 and 12.9 ms | Fixed. The index goes over as one JSON text. `test/decode/worker-index.test.ts` fails without it. |
| 1a | medium | `viv/tile-fade.ts`, made by the fix of the tile fade in part 1 | Without a graphics card every extra fade frame is slow, so the view finishes later. Open CMU-1.svs at 10x in SwiftShader, 2560 by 1440, processor slowed 6 times, 5 runs each. GitHub found it: the hidden tab test took 1,097 ms against a limit of 1,000. | Median 1,661 ms before part 1, 2,016 ms with the fade of part 1 | 1,375 ms | Fixed. The fade is skipped in software rendering and gives up after slow frames. `test/viv/tile-fade.test.ts` covers both. The load of the Mac was about 8. |
| 16 | medium | `overlay/draw-style.ts` and `overlay/object-drawing.ts` | Each step of the opacity slider rebuilds and triangulates every outline on screen. Draw 41,952 cells in 38 chunks and move the opacity by one point a frame. | 54 ms a step, median frame 50 ms, worst 67 to 100 ms, 3.3 s of long tasks in 60 steps | 7.6 to 7.8 ms a step, median and worst frame 16.7 ms, no long task | Fixed. Opacity, width and picking keep the geometry. `test/overlay/object-drawing.test.ts` fails without it. |
| 17 | medium | `overlay/lod.ts`, used once for each chunk and once for its unsure cells | Parts of one set change detail at different zooms. A part with fewer than 500 cells never changes. Between 2 and 7 px the sure cells are dots while the unsure ones, and chunks with few cells, stay full outlines, so the least sure cells stand out most. | 1,000 cells as dots beside 100 as outlines at 5 px | Both as dots at 5 px and both as outlines at 8 px | Fixed. The app hands over the size and count of the whole set. `test/overlay/deck-layers.test.ts` fails without it. |
| 18 | small | `overlay/lod.ts`, `smallShapeCentres` | Cells below the score cutoff are drawn at half strength as outlines and at full strength as dots. | Alpha 128 becomes 255 | 128 stays 128 | Fixed, with a test in `test/overlay/lod.test.ts`. It replaces a test from VIEW-028 (overlay level of detail) that asked for opaque dots. No decision record asks for them. |
| 19 | medium | `nuclei/paged-cells.ts`, `show` | One cell chunk that fails to load stops all later chunks until the view moves. Fail chunk 0 of 3. | 0 of the 2 healthy chunks load | Both load, and the next view asks for the failed one again | Fixed. `test/nuclei/paged-cells.test.ts` fails without it. |
| 20 | medium | `nuclei/run-stream.ts` | One failed request ends the live drawing of a run, and the page does not attach to that run again by itself. Fail one page or one tile. | The stream fails | The run is drawn to its end. It gives up after 5 more tries | Fixed. `test/nuclei/run-stream.test.ts` fails without it. |
| 21 | small | `nuclei/run-stream.ts`, `cancel` | When the cancel request fails, the run says it is being cancelled and a second press does nothing. | No second request | The second press sends one | Fixed, with a test in the same file. |
| 22 | medium | `seen/coverage.ts`, `coverageShare` | The seen share is counted again bit by bit on each camera change that uncovers new area at 10x and above. Pan over unseen tissue. | 4.1 ms a count on a grid of 1016 by 782 cells | 0.35 ms, the same answer | Fixed. The byte test in `test/coverage.test.ts` fails without it. |
| 23 | small | `stage-result-cells.tsx`, `useCellsBigEnough` | Opening a large set sorts all cell sizes with a slow sort on the main thread. | 115 ms for 1,224,058 cells | 12 ms, and the result is kept | Fixed. The size comes from `PagedCells.detail`. |
| 24 | small | `overlay/lod.ts`, `densityRaster`, and `nuclei/summary-density.ts` | The density picture of a set is computed on the main thread. | 244 to 275 ms for 1,224,058 cells | 179 to 208 ms, the same bytes | Partly fixed. For chunks it is now built only when drawn. Proposed task: compute the density picture of a large set in a worker. |
| 25 | small | `overlay/triangulation-worker.ts` | A batch that cannot be sent leaves its worker running. The app does not use this function today. | Not terminated | Terminated | Fixed, with a test in `test/overlay/triangulation-worker.test.ts`. |
| 26 | medium | `access/tile-access.ts`, `fetch` | When the edge refuses a token, every tile that was already on its way renews it again, although a new token is held. Send 20 tiles with one old token and answer 401 to each in turn. | 21 tokens asked | 2 | Fixed. `test/access/tile-access.test.ts` fails without it. ADR 0137 (capability tokens for slide bytes) asks for one renewal. |
| 27 | medium | `access/tile-access.ts`, `token` | After half the lifetime, a renewal that fails is asked again for every tile while the old token still works. Fail the API and read 600 tiles in 60 s. | 600 requests | at most 13 | Fixed. It waits 5 s after a failure. The test is in the same file. |
| 28 | small | `learner/type-learner.ts`, `train` | Corrections that were taken back still decide the predictions, until enough new ones come. Teach 10, forget all 10 and predict. | An answer from the forgotten corrections | No answer, as after a reopened slide | Fixed. `test/learner/type-learner.test.ts` fails without it. |
| 29 | small | `instanseg/input.ts`, `networkInput` | A strip narrower than its padding (under 9 px) is filled from the next row or channel. The app does not use this code today. | Channel 1 holds values of channel 0 | Mirrored | Fixed, with a test in `test/instanseg/input.test.ts`. Larger inputs are unchanged. |
| 30 | medium | `sam/smart-prompt.ts`, `samPixels`, called by `smart-session.ts` | The encoder input is prepared on the main thread, each time the view rests on a new area with smart select on. | 34.8, 35.0 and 34.9 ms for patches of 256, 512 and 1024 px | 5.1, 6.6 and 9.7 ms | Fixed. All values are the same in nine patch sizes from 1 to 2300 px. `test/sam/sam-pixels.test.ts` fails without it. |
| 31 | serious | `aiseg/smart-services.ts` in `apps/web`, `shareServices` | The button that starts the model again gets the same failed model back, so smart select stays dead until the page is reloaded. A worker that crashed showed no button at all. Fail the first start and press "Start the model". | Every later click fails | A new model starts and the click is outlined. The type learner leaves the failed model too, and a stopped worker says so with the same button | Fixed. `test/shared-smart-services.test.ts` and `e2e/smart-select.spec.ts` fail without it. |
| 32 | medium | `aiseg/smart-session.ts` in `apps/web` | When the auto tool or the type learner pushes an area of smart select out of the six embeddings, the click there fails and every repeat fails too. Two users of an engine that holds one embedding. | "Smart select could not outline that" on each click | The area is encoded again and the click is answered | Fixed. `test/shared-model-eviction.test.ts` fails without it. |
| 33 | medium | `aiseg/smart-session.ts` in `apps/web`, `prewarm` | A click waits behind every view that was queued on the way. Rest on three views, then click on a fourth, with a fake encoder of 900 ms on a simulated clock. | 3,340 ms | 1,540 ms, the running encode and its own | Fixed. A prewarm waits until the model is free and is dropped when the view moves on, as ADR 0256 (embedding prewarm) accepts one running encode only. The test is in `test/aiseg-smart-prewarm.test.ts`. |
| 34 | serious | `sam/ort-runtime.ts` and `sam/worker-client.ts` | A lost GPU is never noticed. Crash the GPU process of Chrome after an encode with the real 4-bit encoder and encode twice more. | The first encode fails and the second gave no answer in 30 s | The client stops at once, running and later requests are rejected, and a new client encodes on WebGPU again | Fixed. With finding 31 the bar offers to start the model again. `sam-bench/device-loss.spec.ts` fails without it and runs only where the models are exported. Two tests in `test/sam/worker-client.test.ts` run everywhere. |
| 35 | medium | `sam/inference-engine.ts`, `startUp` | One failed download of the WebGPU encoder sends the session to WebAssembly, where an encode takes 5.3 to 5.9 s. | WebAssembly for the whole session | One more try after 1 s, then WebGPU | Fixed, with a test in `test/sam/inference-engine.test.ts`. A graph that is not published still falls back at once, as ADR 0253 (SAM inference worker) says. |
| 36 | medium | `sam/ort-runtime.ts` | A failed load of the WebAssembly file is kept, so the fallback fails with it and the model does not start. | One request, then the same error for good | One more try after 1 s, and a failure is not remembered | Fixed. `test/sam/wasm-binary.test.ts` fails without it. |
| 37 | small | `sam/model-cache.ts` | No model loads when the browser refuses to open, read or clean its cache, although it could be downloaded. | The load fails | The model is downloaded | Fixed, with two tests in `test/sam/model-cache.test.ts`. |
| 38 | small | `sam/worker-client.ts`, `ready` | `ready` never settles when the client is closed during its start. Nothing in the app waits for it today. | Never settles | Rejected with `SamClientClosedError` | Fixed, with a test in `test/sam/worker-client.test.ts`. |
| 39 | medium | `annotate-task-panel.tsx` in `apps/web`, `undoAiEdit` | Undo pressed while a split is still saving brings the whole cell back and leaves the new part on the slide as well. Hold the answer of the split and press undo. | The undo names 0 parts to remove | It names the 1 new part | Fixed. The parts are looked up when the undo is sent. `e2e/annotate-quick-edits.spec.ts` fails without it. |
| 40 | medium | `annotate-task-panel.tsx`, `run` and `confirmSelected` | A cell confirmed while the answer for the cell before it is on its way is not confirmed, and nothing says so. Hold the first answer, pick the next cell and press D. | 1 of 2 confirmed | 2 of 2 | Fixed. Confirmations wait in the same queue as the other changes, and one cell is sent once. The test is in the same file. |
| 41 | medium | `annotate-task-panel.tsx`, `send` | An older reading of the layer that arrives after a saved change draws the old state again, until something else reads the layer. Confirm one cell, hold the reading that follows, retype another cell and let the reading go. | The cell goes back to its old class | It keeps the new class | Fixed. A saved change drops a reading that is on its way and asks for a new one 400 ms later. The test is in the same file. |
| 42 | medium | `annotate-task-panel.tsx` and `annotations/ai-edit.ts` | A change that the server refused stays in the undo history, so the next undo does nothing that can be seen. Retype a cell, retype it again with an answer of 503 and press undo. | The undo is lost on the refused change | It takes back the first retype | Fixed. A refused change leaves the history, and a refused undo or redo can be pressed again. The app test is in the same file and `test/ai-edit.test.ts` covers the history. |
| 43 | medium | `compare-panes.tsx` in `apps/web`, `lineUp` | An automatic line up that ends after another right slide was picked is applied to the new pair. Hold the overviews, press "Line up automatically", pick another slide and let the overviews go. | "Proposed from the overviews" on the wrong pair | The result is dropped | Fixed. `e2e/compare-viewer-faults.spec.ts` fails without it. No save of the wrong alignment was seen in the test, but the same code saves an alignment that is not zero. |
| 44 | medium | `engine-viewer.tsx` and `compare-panes.tsx` | In compare each pointer move and each camera frame renders the whole viewer. Move the pointer 100 steps over a pane, or zoom with 20 wheel steps. | 100 renders of the viewer and 5.26 ms of script a move, 111 and 114 renders and 761 ms of script for the zoom | At most 2 renders, 1.36 and 1.34 ms a move, 439 and 327 ms for the zoom | Fixed. The state of compare lives in `compare-host.tsx` and only the panes are drawn. Two tests in the same file count the renders. |
| 45 | medium | `engine-viewer.tsx` | The open decision note and the current object of one slide stay on the next one. Write a note on T3 and press "Next slide". | The note panel of T3 is open on the next slide, and the place to resume is saved with T3 for it | Both start empty | Fixed. `e2e/next-slide-state.spec.ts` fails without it. |
| 46 | medium | `compare-panes.tsx` | A cursor shared from compare stands still for colleagues after the pointer left the panes, although ADR 0304 (the shared cursor frame) asks for a "gone" frame. Two pages in one room. | Still shown after 3 s | Gone | Fixed, with a test in `e2e/compare-viewer-faults.spec.ts`. |
| 47 | medium | `patch-export-dialog.tsx` and `annotations/task-export.ts` | One lost answer while the patches are cut ends the wait with "The patches could not be cut", although the job goes on. Reject the first poll. | The dialog stops and nothing downloads | It asks again, up to 10 times in a row, and then says that the server stopped answering | Fixed. `e2e/patch-export-poll.spec.ts` fails without it. |
| 48 | medium | `live-progress.tsx` | The progress popover counts the slides before this one as submitted. Open slide A2 in task RT-14, which is slide 9 of 12. | It gives the position less one, which is 8 | The submitted slides of the reader | Fixed. `e2e/task-progress-count.spec.ts` compares it with the reviews of the reader. |
| 49 | medium | `live-slides.ts`, `liveSlideGroups` | The slide list takes the first review of a slide, whoever wrote it. A slide with a submitted review of a colleague and an open one of mine. | "Submitted" | "To review" | Fixed. `test/live-slides-review-state.test.ts` fails without it. |
| 50 | medium | `annotate-task-panel.tsx` | Each click makes the list of AI objects, the reading order, every outline and every row again. Pick a row among 5,000 AI objects. | 77 and 78 ms a pick | 20 and 20 ms, about one frame | Fixed. The derived lists are kept and a row is drawn only when it changes (`ai-object-row.tsx`). `e2e/annotate-many-objects.spec.ts` fails without it. |
| 51 | medium | `slide-coverage.ts` and `slide-stage.tsx` in `apps/web` | Every camera change that uncovers new area draws the whole stage again. Pan over unseen tissue. | 14 renders for 14 changes in the app on a small slide, 281 for 281 on a grid of 46,000 by 32,914 px | 2 for the same 281 changes | Fixed. The stage keeps only the percent, and the counts go straight to its attributes. `test/slide-coverage-state.test.ts` covers the rule. |
| 52 | medium | `viewed-peek.tsx` | The whole slide peek keeps the seen cells it opened with, because the tracker changes one raster in place. Open it with Z on an unseen slide and move the view. | 0 cells drawn while 21 are seen | 21 | Fixed. `e2e/stage-coverage-renders.spec.ts` fails without it. |
| 53 | small | `slide-stage.tsx` | Each brightness step draws the whole stage. Press the dimmer key 5 times. | 5 renders | at most 1 | Fixed in `stage-bright-magnification.tsx`, with a test in the same file. |
| 54 | medium | `slide-stage.tsx`, now `use-project-class-list.ts` | A class list that failed once is never asked for again, so shapes get no class and nothing says so. Reject the first request. | No classes until a reload | They come with the next try, up to 5 more in about a minute | Fixed. `e2e/stage-panel-faults.spec.ts` fails without it. |
| 55 | medium | `stage-measurement-card.tsx` | A person who may only look at an annotate task is offered "Clear all" for the shapes of the task. Open one as someone not assigned. The server refuses the deletion with 403 `not-assigned`, which `apps/api/tests/test_annotate_layer.py` covers, so nothing was lost. The lead lowered it from serious. | The button is there | It is not, and a ruler of the task has no "Remove" | Fixed, with a test in the same file. |
| 56 | medium | `slide-export-menu.tsx` | An export that loses the connection says nothing. Reject the request. | No message | "The export could not be made" | Fixed, with a test in the same file for the slide export. The dataset export got the same change without a test. |
| 57 | medium | `stage-ai-reading.tsx` | "Tell me when it is ready" promises a notification but tells only a screen reader. | Nothing on screen | A toast | Fixed, with a test in the same file. |
| 58 | medium | `stage-outline-editor.tsx` | Space and a drag over an open outline move the outline, although the viewer says that Space and a drag move the view. | The outline is changed | The view moves | Fixed, with a test in the same file. |
| 59 | medium | `stage-redraw-layer.tsx` | Enter on the focused "Undo" button closes the outline being drawn. Draw 4 points, focus "Undo" and press Enter. | The drawing closes | 3 points are left | Fixed, with a test in the same file. A cancelled touch or pen press is also let go now, which no test covers. |
| 60 | medium | `stage-comments.tsx` and `comments-tab.tsx` in `packages/ui` | The comments tab says there are no threads while they load, and also when the request failed. | "No threads" text | A loader, or an error with "Try again" | Fixed. The test in the same file covers loading, not the error. |
| 61 | small | `stage-objects-panel.tsx`, `sessionAnswer` | Each answer looks through all objects. Three passes over a list where every object is answered, in Node at a load of about 8. | 0.48, 16.6 and 53.8 ms for 200, 1,000 and 2,000 objects | not measured | Fixed with one map. |
| 62 | medium | `slide-stage.tsx`, now `stage-polygon-layer.tsx`, and `heatmap-layer.tsx` | Each step of the object opacity slider draws the whole stage. Press the arrow key 5 times on "Object opacity". | 5 renders | at most 1 | Fixed. The opacity is read by the layer that draws with it. `e2e/stage-results-faults.spec.ts` fails without it. |
| 63 | small | `stage-minimap.tsx`, `useStageBlocks` | The parts around the minimap are measured after each camera change, because the marks on the slide change their style. Pan for 60 frames in a review task. | 59 measurements | at most 3 | Fixed, with a test in the same file. It now measures only when a watched part or something around it changes. |
| 64 | medium | `stage-result-cells.tsx`, `SetCells` | A step of the opacity of a set builds the drawn objects of all its cells again, unless the set is large enough to be paged. | 1,808 typed array cuts for one step | 7 | Fixed. The objects are kept. The test in the same file asks for fewer than 50. The first step after the slide opened still cuts out the cells in view once (871 cuts for 288 cells, the same on v0.133.9), and the next ones 3 each, so the test measures the second step. The time was not measured. |
| 65 | medium | `stage-result-cells.tsx`, `usePagedCells` | Cells of a set whose first request failed never come, and nothing says so. Reject the summary request. | No cells and no message | A message, and up to 5 more tries in about a minute | Fixed, with a test in the same file. |
| 66 | medium | `stage-review-fixes.ts` | An undo can overtake the save it takes back. Hold the save of a new outline for 2.5 s and press "Undo". | DELETE is sent before PUT is answered | DELETE is sent after the answer | Fixed. The edits of a slide are sent one after another. The test in the same file fails without it. |
| 67 | medium | `stage-review-objects.tsx` and `stage-review-fixes.ts` | A split, a merge or an undo that fails says nothing. A failed undo also shows the first outline while the changed one is still saved. Reject the request. | No message | A message, and the saved outline is shown again | Fixed, with tests in the same file for the split and the undo. The merge got the same change without a test. |
| 68 | medium | `annotations/result-objects.ts`, `findResult`, called by `pin-layer.tsx` | Each camera frame looks for the object of every open comment in the whole list of AI objects. Pan for 60 frames in a review task with 5,000 cells and two comments drawn on objects. | 151 ms of script in `PinLayer` | 18 ms | Fixed with an index that is made once for a list. `test/annotations/find-result.test.ts` counts the reads. |
| 69 | medium | `stage-review-objects.tsx`, `mergeCurrent`, and `annotate-task-panel.tsx`, `mergeSelected` | A double press on "Merge 2 regions" or "Merge 2 objects" merges twice. From the server code, the second merge of a review task is refused because the region is merged already, so a message that nothing was changed would follow a merge that was saved. | 2 requests in both | 1 | Fixed. `e2e/review-split-merge.spec.ts` and `e2e/annotate-split-merge.spec.ts` fail without it. In an annotate task a clipper that cannot be loaded now gives a message, which no test covers. |
| 70 | medium | `use-undo-keys.ts`, `use-ai-bridge.ts`, `history.ts` and `ai-edit.ts` in `annotations` | Undo skips an edit when drawn shapes and AI edits alternate. Draw a shape, delete an AI cell, draw another shape and press undo twice. | The second undo leaves the cell deleted | The second undo brings the cell back | Fixed. Each edit has its place in one order. `test/annotations/edit-order.test.ts` covers five edits, undo and redo, and `e2e/viewer-last-files.spec.ts` fails without it. |
| 71 | medium | `use-slide-load.ts` | A refresh in the background that fails empties what the viewer knows about the slide. Let the project requests fail after ten minutes and come back to the window. | The page title loses the name of the slide. The list of result sets comes from the same answer | The name stays | Fixed, with a test in `e2e/viewer-last-files.spec.ts`. |
| 72 | medium | `use-task-run-join.ts` | One lost answer about a model run ends the wait, and the finished run is never added to the task. Reject the first poll. | "failed" while the run goes on | The run joins the task, after up to 9 lost answers in a row | Fixed, with a test in the same file. |
| 73 | medium | `use-run-stream.ts`, `start-run-panel.tsx` and `run-stream-layer.tsx` | A lost request for the last run says "No earlier run on this slide", and a cancel that fails says nothing. | The wrong message, and no message | "The last run could not be loaded. Try again." and "The run could not be cancelled. Try again." | Fixed, with two tests in the same file. A stream that was let go can also no longer come back as ended, which no test covers. |
| 74 | medium | `start-run-panel.tsx` | A run that failed to start keeps its idempotency key when the options change. If only the answer was lost, `start_model_runs` in the API gives back the earlier run with the old options. Fail the first start, pick another scope and start again. | The same key for both | A new key | Fixed, with a test in the same file. The same options still send the same key. |
| 75 | medium | `task-slide-redirect.tsx` | A task link opened while the server does not answer says that the page does not exist. | "Page not found" | "Something went wrong on our side" with "Try again" | Fixed, with a test in the same file. |
| 76 | small | `stage-tips.tsx` | A click on a stage button shows its tip at once. From the code, a tip also stays after its button is gone, and the accessible name keeps the first text when the title changes. | A tip after the click | No tip after a click, and it follows the title and goes with the button | Fixed, with a test in the same file. On the old code that test stops at the click, so the other two were not run there. |
| 77 | small | `tile-loading.tsx` | "Source status" on the slow source hint is offered to people who may not open the admin page. | The button is there | It is not | Fixed, with a test in `e2e/tile-loading.spec.ts`. That test was not run on the old code, but the older test there passed for the same person only while the button was shown. |

The times in rows 5 and 6 come from Node on the same Mac, not from the browser. They are means of 40 runs and the median of 3 runs. Row 13 is also from Node, against a local server. Row 30 is from Node too, the median of 25 runs at a load of 5.5 to 7.3, so it is not a browser number. Row 15 is from headless Chrome, the median of 9 posts to 6 workers with indexes of 0.97, 5.56 and 8.46 MB of JSON. Reading the message in a worker took 1.7, 8.7 and 13.7 ms before, and parsing the text takes 1.0, 6.1 and 9.1 ms, measured on the page. Rows 44 and 50 are from the production build of the app in headless Chrome on SwiftShader, at a load of 3.0 to 4.3. Row 44 is the script time that Chrome reports, one run before and two after. Row 50 is the median of 9 picks, two runs before and two after.
| 100 | medium | `annotations/ai-layer.tsx` | Escape in the middle of dragging an AI cell does not stop the drag. Drag C1, press Escape and let go. | The cell is moved | It stays where it was and stays picked | Fixed. `e2e/drawing-quick-input.spec.ts` fails without it. |
| 101 | medium | `annotations/ai-layer.tsx` | A finger that starts on the picked AI cell moves the cell, although a finger pans in the other tools. | The cell is moved and saved | It is not, and a still tap still picks | Fixed, with a test in the same file. The tap itself has no test. |
| 102 | medium | `annotations/ai-layer.tsx` | The release of another pointer ends the drag of an AI cell and saves it half way. | Saved at the release of the other pointer | Saved once, at its own release | Fixed, with a test in the same file. |
| 103 | medium | `annotations/ai-layer.tsx` | Space and a drag over an AI cell move the cell and not the view, as finding 58 (the open outline) did. | The cell is moved | The view moves | Fixed, with a test in the same file. |
| 104 | medium | `annotations/ai-layer.tsx` | With one cell picked, Enter on a focused button opens the cell for editing and the button is not pressed. Focus "Split" and press Enter. | Nothing is split | The split starts | Fixed, with a test in the same file. Enter on a row of the object list still opens the cell. |
| 105 | medium | `annotations/brush-layer.tsx` | A stroke vanishes without a word when the brush library cannot be loaded. The app first reloads the page once, on purpose, so this is the failure after that. | No message | A toast asks to draw it again | Fixed, with a test in the same file. |
| 106 | small | `annotations/click-press.ts` | A pan of the click tools whose release was missed does not end at the next move, so the next click is lost. | The pan stays open | It ends | Fixed. `test/click-press.test.ts` fails without it. |
| 107 | small | `annotations/brush-layer.tsx` | The outline of the painted map is made again on each camera frame. | 20,000 points take 2.3 ms a frame in Node, only the string | Made once for each change of the map | Fixed with a transform. Not measured in the browser. The brush keys also stop working while typing, without a test. |
| 108 | medium | `annotations/auto-layer.tsx` | Escape while the model of Auto region still loads shows nothing, and the tool takes no new area until the load ends. Hold the model file, click and press Escape. | The frame stays, a second click is ignored | The frame goes at once and a second click starts | Fixed. `e2e/layers-faults.spec.ts` fails without it. A load that ends after the layer is gone also starts no outline worker any more, which no test covers. |
| 109 | medium | `annotations/arrow-layer.tsx`, `auto-layer.tsx`, `measure/ruler-layer.tsx` | An arrow is built on the document as last drawn, so a change made since then is deleted. Draw two arrows in one task of the page. | 1 arrow is left | 2 arrows | Fixed by asking for the newest document, with a test in the same file. The ruler and Auto region had the same code and got the same fix, without a test of their own. |
| 110 | medium | `aiseg/smart-services.ts`, `shareServices` | On Best, Auto region used first puts its browser-only model in the place of the server model. Smart select then gets it and never asks the server, and nothing says so. | 1 load, without a slide | 2 loads, the second for the slide | Fixed. `test/one-click-tiers.test.ts` fails without it. Auto region first and Smart select second now hold two models in memory. |
| 111 | medium | `annotations/conflicts.ts`, `adoptTheirs` | "Keep theirs" leaves my class on an outline a colleague gave another class, and it joins the hole of a painted area to its edge. | My class, 1 ring | Their class, 2 rings | Fixed. Two tests in `test/annotation-conflicts.test.ts` fail without it. |
| 112 | medium | `annotations/hit-test.ts`, `isInsideFill` | A click in the hole of a painted area picks the area. | Picked | Not picked, its edge still is | Fixed. `test/annotation-layers.test.ts` fails without it. |
| 113 | medium | `annotations/layers-tree.tsx` | Dragging in the colour window of a layer makes one undo step for each colour passed. Send 4 colours and undo once. | The third colour | The colour before | Fixed. The colour is kept when the window reports its change, and the row shows it live. Test in `e2e/layers-faults.spec.ts`. |
| 114 | medium | `annotations/layers-tree.tsx` | Enter or Escape in the rename field of a layer drops the keyboard focus. | Focus on nothing | Focus on the name of the row | Fixed, with a test for each key in the same file. Renaming a class group makes a new row, which still loses it. |
| 115 | medium | `annotations/layers-tree.tsx` | A press in the menu of a layer that slips a few pixels drags the layer behind the menu. | The row is dragged | It is not | Fixed, with a test in the same file. |
| 116 | small | `annotations/layers-tree.tsx` | Escape does not let go of a layer that is being dragged. | It is moved | It stays | Fixed, with a test in the same file. |
| 117 | medium | `annotations/layers-panel.tsx`, `layers-tree.tsx` | Someone who may only look gets the buttons to add, move, hide, lock, rename and group layers, and none does anything. | Shown | Gone, and the eye and lock of a row only show the state | Fixed, with a test in the same file for the panel. |
| 118 | medium | `annotations/comment-anchors.tsx` | The menu of a right click near the right or bottom edge is cut off, and Escape drops the selection with it. | It ends 211 px past the edge | It stays on the slide, Escape closes only the menu | Fixed, with a test in the same file. |
| 119 | medium | `annotations/document.ts`, `clear.ts`, `classes.ts`, `use-saved-annotations.ts` | Deleting, giving a class to or loading many shapes copies the whole list for each shape. Node, median of 5, load 3 to 7. | 1,000 shapes: 14, 25 and 14 ms. 5,000 shapes: 399, 836 and 403 ms | 1,000: 0.2, 0.2 and 0.1 ms. 5,000: 0.7, 1.0 and 0.5 ms | Fixed with one copy for all. A test in `test/annotation-clear.test.ts` shows the same result as one by one. The load before also counts making the points. |
| 120 | small | `annotations/pin-layer.tsx` | The layer names of the last slide stay until the layers panel of the next slide is open, so a comment on "Group 1" could show the name from the other slide. | Read from the code | Cleared with the slide | Fixed in one line, without a test. |
| 130 | serious | `annotations/live-batch.ts` | My own new shape vanishes when a colleague's change is shown. The list was read before my shape was saved, so the plan takes mine for one that was deleted. | Mine is removed from the screen, the server still has it | It stays | Fixed: only a shape that was known when the list was asked for can count as deleted. `test/annotation-live-batch.test.ts` fails without it. |
| 131 | medium | `annotations/live-batch.ts` | Two reads of the shared layer overlap and the older answer comes last. It replaces the newer one. | The newest shape of the colleague is missing | It is there | Fixed: an answer older than the last one taken is dropped. Test in the same file. |
| 132 | medium | `annotations/live-apply.ts` | A colleague cuts or paints an area so that it has two parts. Here it is a plain outline, so taking the change throws and no change of the batch arrives. | An error | The area with 2 rings, with its ID, layer and lock | Fixed. `test/annotation-live-apply.test.ts` fails without it. |
| 133 | serious | `annotations/use-saved-annotations.ts` | In a shared task a second layer edit made while the first one is being saved goes out with the old version. The API client throws on the refusal, so the reload for that case never ran and the same request was sent every 4 seconds. | The second layer is not saved within 12 s | Saved | Fixed: one write after the other, and a refusal now reloads the groups. Test in `e2e/annotation-tools-faults.spec.ts`. |
| 134 | serious | `annotations/use-saved-annotations.ts` | One failed read of the annotations when a slide opens leaves the slide without them, and nothing says so. | `loading` without an end | Asked for again after 3 s, with a message | Fixed, with a test in the same file. |
| 135 | medium | `annotations/use-saved-annotations.ts` | If only the read of the layers fails, the next layer edit writes a list without the saved layers and without a version. | Read from the code and the fake API | The layers are read again before anything is written | Fixed, without a test. |
| 136 | serious | `annotations/use-saved-annotations.ts`, `use-live-guard.ts` | Undo pressed in the middle of a drag. The undo deletes the shape, the drag brings it back without its saved ID, and it is not saved any more. | 0 shapes in the test | 1 shape, also after a reload | Fixed: undo and redo wait while the pointer is pressed on the slide. Test in `e2e/annotation-tools-faults.spec.ts`. |
| 137 | medium | `annotations/pin-layer.tsx` | A comment pin dragged with one quick flick does not move and opens its thread. | Moved by 0 px | Moved by 80 px | Fixed, with a test in the same file. Another pointer also no longer ends the drag. |
| 138 | medium | `annotations/pin-layer.tsx` | Enter on a comment pin does nothing. | No thread | The thread opens | Fixed, with a test in the same file. |
| 139 | medium | `annotations/pin-layer.tsx` | The server lets only the author or an owner move a pin. A refused move stays on my screen until the slide is opened again, without a word. | Stays at the new place | Goes back, with a message | Fixed, with a test in the same file. |
| 140 | medium | `annotations/pin-layer.tsx` | A comment that is saved late closes the next one that is being written, with its text. | The text is gone | It stays | Fixed, with a test in the same file. |
| 141 | small | `annotations/pin-layer.tsx` | "The thread did not save" stays for the next comment after a failed one. | Shown | Not shown | Fixed, with a test in the same file. |
| 142 | medium | `annotations/target-composer.tsx` | The window for a new comment is cut off near the right or bottom edge. | It ends 240 px past the edge | It stays on the slide | Fixed, with a test in the same file. |
| 143 | medium | `annotations/pin-layer.tsx` | Deleting several threads fails for one of them. The next try counts the ones already gone as failed, so the shapes can never be deleted. | Read from the code | A thread that is gone counts as deleted | Fixed, without a test. |
| 144 | medium | `annotations/select-layer.tsx` | With a shape picked, the arrow keys in an open menu move the shape and Enter on a focused button opens the shape for editing. | The menu does not move, the button is not pressed | Both work, the shape stays | Fixed with `control-focus.ts`, with a test for each in the same file. The same holds for lists, sliders, tabs and dialogs. |
| 145 | medium | `annotations/polygon-layer.tsx`, `stage-pointer.ts` | With a drawing tool on, Space does not press a button that the keyboard has in focus, and Enter closes the open outline instead. | No layer is added | Added, and the outline stays open | Fixed, with a test in the same file. Space still pans after a click on a button. |
| 146 | medium | `annotations/select-tool.ts`, `proposals.ts`, `document.ts` | Dragging, nudging or copying many shapes and accepting many proposals copy the whole list for each shape. Node, median of 5, load 8. | 1,000: 60 and 58 ms. 5,000: 1,640 and 1,132 ms (one drag step, one accept) | 1,000: 1.9 and 3.2 ms. 5,000: 5.9 and 7.8 ms | Fixed with one copy for all. The existing unit tests of the document and the proposals pass unchanged. |
| 147 | medium | `annotations/smart-layer.tsx` | After Smart select failed to start, each click waits in a queue without an end. | 1 queued | 0 queued, 1 point | Fixed: the next click starts it again. Test in `e2e/annotation-tools-faults.spec.ts`. |
| 148 | small | `annotations/result-objects.ts` | A result outline that moved without a new point is not passed on, so the frame of a comment stays at the old place. | The old outline | The new one | Fixed. `test/result-objects-store.test.ts` fails without it. |
| 149 | small | `annotations/text-layer.tsx`, `smart-layer.tsx`, `use-proposals.ts` | Text labels, Smart select and accepting proposals build on the document as last drawn, as finding 109 (an arrow deletes a newer change) did. | Read from the code | The newest document | Fixed, without a test of their own. |
| 150 | small | `screens/review/slide-export-items.ts` | An export from the menu of the review screen that fails says nothing. | Read from the code | The same message as in the viewer | Fixed, without a test. |
| 151 | small | `annotations/pin-thread.tsx` | While a thread is open, the measurements of all shapes are made again on each camera frame. Node, median of 5, load 8. | 4.3 ms a frame with 5,000 shapes | Once for each change of the document | Fixed. A click on the mark of an open thread also closes it now instead of opening it again. |
| 180 | medium | `viv/viv-route.ts`, `settled`, left open by finding 1a | A fade frame whose drawing takes 8 ms or more is drawn twice, because the check for the next fade step runs right after the draw. Found by Gemini 4 Carbon, confirmed in the code. | Two draws in a slow frame | One draw a frame | Fixed with `stepDue`, tested in `test/viv/tile-fade.test.ts`. |
| 181 | medium | `viv/tile-fade.ts`, `drawn` | The fade never gives up when every frame takes 200 ms or more, because the fade is over before the next frame is counted. Found by Carbon. | Every batch of tiles shows one frame late | Gives up after three such frames | Fixed, tested in the same file. |
| 182 | medium | `decode/range-cache.ts`, `passThrough` and `fetchSegment` | A server that ignores the range sends the whole slide, and an exact read takes all of it. Found by Carbon. | The whole file is read | The answer is closed before its first byte is read | Fixed, `test/decode/range-cache.test.ts` fails without it. |
| 183 | medium | `sam/worker-client.ts` | A model worker that failed to start or broke is never ended, so its memory stays in use until each holder closes it. Found by Carbon. | The worker lives on | Ended at the failure | Fixed, `test/sam/worker-client.test.ts` fails without it. |
| 184 | small | `presence/shared-cursor.ts` | A shared cursor at rest is not seen by a colleague who opens the slide later. Found through a test that failed by chance. | No cursor until the next move | Shown within 5 seconds | Fixed with a repeat, as the shared view has. |
| 200 | small, developer mode only | `custom-webgpu/custom-webgpu-route.ts`, `placeTiles` | While sharper tiles fade in, the coarser one under them is gone, so the page shows through the slide. Zoom in one level on `CMU-1-Small-Region.svs` and read the pixel in the middle of each frame. | 12 of 89 frames see-through | 0 of 90 | Fixed. `test/custom-webgpu/route-tiles.test.ts` and `browser/alternate-tile-swap.spec.ts` fail without it. |
| 201 | small, developer mode only | The same file | The tile fade ignores reduced motion, as finding 2 did on Viv. | 200 ms | 0 ms | Fixed, with a test in `route-tiles.test.ts`. |
| 202 | small, developer mode only | The same file, `ensureAtlas` | A view that grows, such as when a side panel closes, throws every loaded tile away and reads them again. Widen the view from 500 to 1,180 px in 40 steps. | 34 of 41 frames without the slide | 0 of 41 | Fixed. The tiles are copied into the larger texture. `browser/custom-webgpu-resize.spec.ts` fails without it. |
| 203 | small, developer mode only | The same file, `placeTiles` | A tile whose read failed leaves a hole and is never read again while the slide is open. | A hole, 4 reads after coming back | The coarser tile, 8 reads after coming back | Fixed, with a test in `route-tiles.test.ts`. |
| 204 | small, developer mode only | `deck-webgpu/deck-webgpu-route.ts` | The deck.gl WebGPU route has the same see-through fade and ignores reduced motion. | 4 of 8 drawn frames see-through | 0 of 12 | Fixed. This route swaps a tile without a fade, unless a duration is given. `browser/alternate-tile-swap.spec.ts` fails without it. |
| 205 | small, developer mode only | `viv/slide-viewport.ts` and `slide-stage.tsx` | When the graphics device of the custom route is lost for good, the slide stays frozen, while the deck.gl route goes back to Viv. | No fallback is wired | The same fallback as the deck.gl route | Fixed. Found by reading, checked by types only, because a second device hangs in SwiftShader inside the app. |
| 206 | medium | `annotations/use-saved-annotations.ts`, `takeServer` | Any change by a colleague empties my undo and redo. Draw, let a colleague draw, press undo. | No step left | All my steps stay, and undoing them leaves the colleague's shapes alone | Fixed with `carryServerChanges` in `history.ts`. Three tests in `test/annotation-history.test.ts`. No decision record asked for the old behaviour. |
| 207 | medium | `viewer/stage-review-fixes.ts` | A merge or split in a review task is sent while an outline is still being saved. If the outline of the region that stays arrives last, `save_review_edit` puts the single outline over the merged one. Hold the answer of the outline and press "Merge". | The merge is sent before the outline is answered | It is sent after | Fixed. All three now wait in the same line. The new test in `e2e/review-split-merge.spec.ts` fails without it. The overwritten outline was read in the server code, not run. |
| 208 | small | `viewer/task-slide-check.tsx` | The page is empty while the task loads. Hold the task request. | An empty page | "Opening the slide" | Fixed. The new test in `e2e/viewer-task-truth.spec.ts` fails without it. |
| 209 | medium | `viewer/stage-opinion.tsx`, `useSlideSubmit` | A submit that fails after the reader went to another slide says nothing, so the slide looks submitted. Hold the submit, move on and answer 503. | No message | A message says that the slide was not submitted | Fixed. The new test in the same file fails without it. |
| 210 | medium | `annotations/save-queue.ts` with `annotations.py`, `add` | A create whose answer is lost is sent again, and the server has nothing to know it by, so the shape is stored twice. | Two shapes, by reading both sides | not changed | Proposed task: the app sends its own ID with each new shape and the server answers a repeat with the stored shape. It touches three routes, the client and the fake API. |

## Parts

| Part | Scope | State |
| --- | --- | --- |
| 1 | Drawing core: `viv`, `engine`, `camera`, `memory`, `workers` | read, this file |
| 2 | Input | done, suspicion 5 shown and fixed (finding 11) |
| 3 | Pixel sources and decoding | done, eight of nine suspicions shown and fixed (findings 7, 8, 9, 10, 12, 13, 14 and 15), one looked at and not a fault |
| 4 | Overlays, nuclei, patches and seen area | done, ten findings (16 to 25) |
| 5 | Models in the browser: instanseg, learner, sam, access, and `index.ts` | done, thirteen findings fixed (26 to 38) |
| 6 | `apps/web/src/viewer`, first part | done, 55 files and 7,596 lines read, twelve findings fixed (39 to 50) |
| 7 | `apps/web/src/viewer`, second part | done, 49 files and 7,463 lines read, eleven findings fixed (51 to 61) |
| 8 | `apps/web/src/viewer`, third part | done, 63 files and 7,549 lines read, sixteen findings fixed (62 to 77) |
| 9 | `apps/web/src/annotations`, first part | done, 52 files and 8,780 lines read, twenty-one findings fixed (100 to 120) |
| 10 | `apps/web/src/annotations`, second part | done, 54 files and 8,396 lines read, twenty-two findings fixed (130 to 151) |
| 11 | Alternate renderers: custom-webgpu and deck-webgpu | done, 20 files and 4,535 lines read, six findings fixed (200 to 205), then five suspicions of earlier parts followed (206 to 210) |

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

## NDPI memory

The page `browser/page/pan.html` in a production build, `CMU-1.ndpi` served from this Mac, six workers. The pan was three rows of 13,200 px at 20x with 2,400 px between them, then the same way back, then jumps between 5x, 10x and 20x. Each worker's memory comes from `performance.measureUserAgentSpecificMemory`. Two runs for each limit, the load of the Mac was 7.5 to 12.9.

| Limit a worker | All workers after the pan | After the way back and the jumps | Tiles decoded | Fetches | Settle after the pan |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 96 MiB | 458 and 449 MiB | 473 and 476 MiB | 717 and 708 | 185 | 249 and 250 ms |
| 16 MiB | 133 and 133 MiB | 151 and 151 MiB | 717 and 717 | 185 | 250 and 250 ms |
| 8 MiB | 99 and 100 MiB | 103 and 103 MiB | 712 and 717 | 185 | 250 and 248 ms |

The larger limit made nothing faster, because Viv keeps the drawn tiles itself and the page keeps the downloaded bytes. 16 MiB holds 21 pieces of 512 by 512 px. A level without restart markers is decoded as one piece, and the newest piece is always kept, whatever its size. In the three public slides only the 800 by 596 px level of `CMU-1.ndpi` is like that.

## Golden images

The full golden run gave 127 passed, 2 skipped and 3 failed. The same three fail with the same pixel counts on the untouched source of `a4824899` on this Mac, so these fixes did not cause them. No golden was approved or changed.

| Golden | Pixels that differ |
| --- | --- |
| `viv-cmu-1-small-region-converted-zstd-zarr-fit` | 517 (0.108%) |
| `viv-overlay-id-labels` | 2,148 (1.790%) |
| `viv-huron-1-uncompressed-tif-fit` | 1,200 (0.250%) |

The run was repeated with all nine fixes of parts 2 and 3 in place. It gave the same 127 passed, 2 skipped and 3 failed, with the same three names and pixel counts.

With the fixes of part 4 in place the run again gave 127 passed, 2 skipped and 3 failed, with the same three names. The 61 overlay and cell browser tests pass too. No picture shows a set of 500 cells or more, so no golden covers findings 17 and 18.

With the fixes of part 5 in place the run gave the same 127 passed, 2 skipped and 3 failed, with the same three names and pixel counts.

On Linux CI the golden job passed in the last two runs that were not cancelled, 51742169906 on `f99516d9` and 51733283964 on `eb547245`, so the three differences belong to this Mac.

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

Both parts were read whole on 2026-12-24. Of the ten suspicions, nine were shown by a test or a measurement and fixed. They are findings 7 to 15 at the top. The tenth is below.

### Looked at and not a fault

- A block refused with status 403 stays uncached until the slide is closed, in `refused` of `range-cache.ts`. The edge answers 403 on a tile only for a token of another slide and for bytes that hold a label or macro image (`apps/edge/src/tiles.ts`), and neither changes while a slide is open. An expired token is a 401 and is not remembered. The refused reads still work through exact ranges, and `test/decode/range-cache.test.ts` already covers that. No code or test was added.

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

## Part 4: overlays, nuclei, patches and seen area

Read whole on 2026-12-24, in the order overlay, nuclei, patch, seen. The findings are 16 to 25 at the top.

Row 16 is from a production build in headless Chrome, 1440 by 900, on `CMU-1.svs` with generated cells of 14 corners, three rounds with the order of the builds swapped. The load was 4.4 at the start, slightly above the 4 that was asked for. To repeat it, run `node frame-bench/tile-fade-build.ts before` on the old source and the same with `after` on the new one in `packages/viewer-engine`, then `FRAME_BENCH_HEADLESS=1 pnpm exec playwright test -c playwright.frame.config.ts object-opacity`. Rows 22, 23 and 24 are medians or ranges from Node on made-up data, with a load of 4 to 10, so they show the size of the gain and not a frame time in the browser.

### Checked and found sound

- Overlays hold no pickable layers, so a hover never reads the GPU. A pan inside the cull window keeps every data object, and the window has two cells of padding with hysteresis.
- Culling keeps a margin of three cell sizes, so a cell that reaches into the view is drawn. Larger shapes are never culled.
- The layer cache drops an overlay's data when it leaves the list.
- The detail limits of 2 px, 7 px and 500 cells come from VIEW-028 (overlay level of detail) and were kept.
- Dots while a software renderer moves are the choice of ADR 0399 (cells draw as dots while a software renderer moves).
- A chunk wanted by two views is requested once, an older view stops when a newer one arrives, and eviction never takes a chunk in view.
- A streamed run rebuilds at most every 3 s and only the blocks that changed.
- A patch read shared by two callers is aborted only when both have left.
- The seen area counts a cell when its centre is on screen at 10x or more, a failed send keeps its cells and tries again later.

### Suspected, not shown

- Removed or retyped cells stay in the density picture, because it is made once from the summary. Removing cells and zooming out would show it.
- An aborted patch read is not cancelled inside the patch worker, so a fast pointer may queue reads nobody wants. Counting worker reads during a fast hover would show it.
- A slow old patch read that ends after a newer one becomes the anchor again and may cost one more read. A test with two delayed reads would show it.
- `TextLayer` gets no character set, so an ID with letters outside ASCII may lose them. The app does not draw ID labels with it today.
- Painting a very long stroke tests each cell against each point on the main thread. Timing a stroke over many tiles would show it.
- At the deepest zoom a view can be smaller than one seen-area cell and miss its centre, so nothing is counted there. A 4x zoom on a slide wider than 131,072 px would show it.

### Files read in part 4

44 files, 6484 lines, all under `packages/viewer-engine/src`, with the line counts before the fixes.

| File | Lines |
| --- | ---: |
| `nuclei/cell-chunk.ts` | 58 |
| `nuclei/cell-confidence.ts` | 52 |
| `nuclei/cell-edits.ts` | 57 |
| `nuclei/cell-summary.ts` | 118 |
| `nuclei/chunk-cache.ts` | 77 |
| `nuclei/paged-cells.ts` | 375 |
| `nuclei/pfc.ts` | 138 |
| `nuclei/rebuild-gate.ts` | 59 |
| `nuclei/run-stream.ts` | 355 |
| `nuclei/streamed-scene.ts` | 259 |
| `nuclei/summary-density.ts` | 21 |
| `overlay/agreement.ts` | 145 |
| `overlay/batch-types.ts` | 23 |
| `overlay/batches.ts` | 218 |
| `overlay/colormap-data.ts` | 56 |
| `overlay/colormaps.ts` | 47 |
| `overlay/controller.ts` | 77 |
| `overlay/cull-grid.ts` | 262 |
| `overlay/deck/binary-data.ts` | 188 |
| `overlay/deck/overlay-layers.ts` | 701 |
| `overlay/deck/shader-warmup.ts` | 61 |
| `overlay/draw-constants.ts` | 13 |
| `overlay/draw-style.ts` | 244 |
| `overlay/field-maps.ts` | 104 |
| `overlay/heatmap.ts` | 117 |
| `overlay/labels.ts` | 201 |
| `overlay/lod.ts` | 276 |
| `overlay/object-drawing.ts` | 125 |
| `overlay/outline-modes.ts` | 129 |
| `overlay/outline-style.ts` | 16 |
| `overlay/overlay.ts` | 195 |
| `overlay/painted-map.ts` | 224 |
| `overlay/pin-icons.ts` | 119 |
| `overlay/same-content.ts` | 39 |
| `overlay/triangulation-worker.ts` | 79 |
| `overlay/types.ts` | 120 |
| `overlay/view-map.ts` | 221 |
| `overlay/z-order.ts` | 22 |
| `patch/patch-reader.ts` | 294 |
| `patch/protocol.ts` | 22 |
| `patch/worker-client.ts` | 152 |
| `patch/worker-runtime.ts` | 55 |
| `seen/coverage.ts` | 208 |
| `seen/tracker.ts` | 162 |

## Part 5: models in the browser

Read whole on 2026-12-24: 26 files and 4,801 lines. No file of this part is left to read. `index.ts` was the only file directly in `src`. It holds exports and nothing else.

### The eight suspicions

All eight were shown by a test and fixed. They are findings 31 to 38 at the top. None was left as "looked at and not a fault". Two effects of the fixes are on purpose.

- On the Best model a prewarm of a new view now waits for the answer to the view before it, because an encode there includes the call to the server. A click never waits for that call to be sent.
- A start without any network shows its message one to two seconds later than before, because each download is tried twice.

### Checked and found sound

- Sessions are created one at a time and runs never overlap, tensors of feeds and outputs are disposed on success and on failure, and embeddings are limited to six.
- A prompt that was overtaken answers `stale` and draws nothing. Prompts that touch the inner edge of the decoder window are decoded again on the whole area.
- Closing either client ends its worker and rejects what was waiting.
- A model file is checked before it is stored or used, and the edge answers 304 to a model that did not change.
- Token renewal is shared by tiles that ask at the same time, and a two hour session has no refused tile.
- In Node at a load of 6 to 8, pasting the window masks took 2.8 ms and pooling 100 cells 13.3 ms, both in the worker. Turning the mask into an outline took 15.0 ms on the main thread, which is under one frame.

### Files of part 5

All under `packages/viewer-engine/src`.

| File | Lines |
| --- | ---: |
| `access/signed-slide.ts` | 422 |
| `access/tile-access.ts` | 78 |
| `instanseg/index.ts` | 63 |
| `instanseg/input.ts` | 186 |
| `instanseg/labels.ts` | 426 |
| `learner/features.ts` | 156 |
| `learner/learner-state.ts` | 152 |
| `learner/protocol.ts` | 52 |
| `learner/same-image-protocol.ts` | 148 |
| `learner/type-learner.ts` | 226 |
| `learner/worker-client.ts` | 132 |
| `learner/worker-runtime.ts` | 119 |
| `sam/embedding-window.ts` | 169 |
| `sam/inference-engine.ts` | 605 |
| `sam/model-cache.ts` | 270 |
| `sam/ort-runtime.ts` | 54 |
| `sam/ort-wasm-urls.d.ts` | 2 |
| `sam/ort-wasm-urls.js` | 2 |
| `sam/protocol.ts` | 52 |
| `sam/runtime.ts` | 19 |
| `sam/smart-prompt.ts` | 139 |
| `sam/variants.ts` | 64 |
| `sam/wasm-binary.ts` | 22 |
| `sam/worker-client.ts` | 208 |
| `sam/worker-runtime.ts` | 102 |
| `index.ts` | 933 |

## Part 6: the viewer screen, first part

Read on 2026-12-24 in two sittings, all 55 files whole. The first read 14 files and gave findings 39 to 42, the second read the other 41 and gave 43 to 50. Line counts are those before the fixes.

### Looks right from the code

- `SlideStage` is keyed by the slide, so the selection, the undo history, the guided check and the notices of the annotate task panel start empty on the next slide.
- The hover card lets go of its listeners, its frame and its camera and store subscriptions, and it closes on a camera move, a press, a wheel and a touch.
- The compare home pane stops its size observer and its pointer listener when it closes.
- `ChunkDrawings` builds a chunk again only when its key changes and clears the chunks that left.
- `guided-check.tsx`, `lab-layer.tsx`, `performance-hud.tsx` and `magnification-control.tsx` let go of their frames, timers, observers and listeners.
- A click on a cell looks at every loaded cell. That took 0.5 ms for 5,000 cells, 9.8 ms for 100,000 and 49 ms for 500,000 in Node at a load of 5.7, and it runs once a click.
- Retypes of a picked cell wait in a queue, and an older answer does not replace a newer one.
- With "Shared cursor" off the cursors of colleagues are hidden on purpose, as ADR 0304 (the shared cursor frame) says.

### Suspected, not shown

- `cell-comment-objects.ts` keeps its loaded cells when the wanted list becomes empty. No visible effect was found in the code, and it was not run. Closing the last comment on a cell and reading the published objects would show it.
- The slide list asks for the AI progress of a slide once and does not ask again, so an open list may stay at its first percent. Leaving the list open during a run on another slide would show it.
- Until the neighbours of a new slide are known, "next slide" follows the list by label, while the server orders by its own rule. Two quick presses in a project without folders may open another slide than two slow ones. Holding the neighbours answer would show it.
- `narrow-screen-gate.tsx` takes the viewer away below 768 pixels, so a note that is being written may be lost when a tablet is turned. Resizing the window with an open note would show it.

### Files read in part 6

| File | Lines |
| --- | ---: |
| `annotate-task-panel.tsx` | 1103 |
| `area-keys.tsx` | 102 |
| `calm-camera.ts` | 55 |
| `cell-comment-objects.ts` | 79 |
| `cell-hover-data.ts` | 175 |
| `cell-hover-layer.tsx` | 226 |
| `cell-hover-place.ts` | 71 |
| `cell-hover-store.ts` | 64 |
| `chunk-drawings.ts` | 77 |
| `class-paint.ts` | 134 |
| `comment-reach.tsx` | 99 |
| `compare-home.tsx` | 107 |
| `compare-panes.tsx` | 708 |
| `compare-still-pane.tsx` | 160 |
| `engine-viewer.tsx` | 718 |
| `first-read-guard.tsx` | 30 |
| `focus-object.ts` | 58 |
| `guided-check.tsx` | 123 |
| `inspector-slots.tsx` | 37 |
| `jump-to-zoom.ts` | 16 |
| `lab-layer.tsx` | 196 |
| `lab-plan.ts` | 67 |
| `lab-route.ts` | 25 |
| `live-progress.tsx` | 133 |
| `live-review.ts` | 40 |
| `live-slides-popover.tsx` | 137 |
| `live-slides.ts` | 215 |
| `live-top-bar.tsx` | 469 |
| `load-engine.ts` | 8 |
| `magnification-control.tsx` | 172 |
| `mode-correction.ts` | 30 |
| `narrow-screen-gate.tsx` | 41 |
| `no-classes-card.tsx` | 53 |
| `object-draw-layer.tsx` | 67 |
| `object-stage.tsx` | 204 |
| `old-slide-address.ts` | 15 |
| `open-failure-alert.tsx` | 42 |
| `open-failure.ts` | 80 |
| `outline-draft.ts` | 102 |
| `outline-layer.tsx` | 56 |
| `outline-mode.ts` | 53 |
| `pane-set-chooser.tsx` | 119 |
| `pane-sets.ts` | 44 |
| `pane-turn.tsx` | 124 |
| `patch-export-dialog.tsx` | 188 |
| `peek-picture.ts` | 111 |
| `percent-slider.tsx` | 34 |
| `performance-hud.tsx` | 78 |
| `picked-cell-retype.tsx` | 123 |
| `proposal-enter.ts` | 68 |
| `remote-copy.ts` | 21 |
| `remote-slide-notice.tsx` | 77 |
| `result-cell-pick.ts` | 127 |
| `result-set-state.ts` | 56 |
| `return-page.ts` | 79 |

## Part 7: the viewer screen, second part

Read on 2026-12-24, all 49 files whole. Line counts are those before the fixes. All ten app tests were run on the code before the fixes and failed there. The pan count of finding 51 came from one of them, which was then replaced by the unit test, because on a small slide the percent changes with every seen cell.

### Looks right from the code

- `route-picker.ts` runs route changes in a queue and does nothing after it is closed.
- `run-stream-layer.tsx`, `stage-issue-cards.tsx`, `stage-minimap.tsx` and `stage-cell-type-bar.tsx` let go of their timers and observers.
- A failed read of the stored seen area shows a lower percent only until the next batch is sent, because the answer brings the whole raster.
- `useSlideSubmit` drops the dialog, the error and the submitted state of the last slide, and a second press while it sends does nothing.
- `StageObjectNotes` and `StageGuidedView` are keyed by the object, so a draft or a pressed button does not move to the next one.
- The count of refused saves only grows, so a dismissed notice does not hide a later one.

### Suspected, not shown

- The object opacity slider still draws the whole stage at each step, through `useStageDisplay` in `slide-stage.tsx`. Counting renders during a drag would show it.
- `useStageBlocks` in `stage-minimap.tsx` measures its blocks after each style change in the stage, which may be once a frame in a pan. A processor profile of a pan would show the cost.
- `WaitingForGpu` in `run-stream-layer.tsx` changes a status line each second, so a screen reader may read it each second. Listening with VoiceOver would show it.
- The ruler is offered to a person who may only look at an annotate task, and its save may be refused. A run against the real API would show it.
- The note editor may open by itself when the notes of the same object are opened again from a thread, because `editRequest` in `stage-object-notes.tsx` starts from zero.
- A submit without questions keeps "Submitting" on the next slide when the reader moves on before the answer. Holding the answer would show it.
- `crossingEdges` compares all edges at each step of an outline drag. It took 3.4 ms for 1,000 points and 24.6 ms for 2,000 in Node. Whether outlines get that long was not checked.

### Files read in part 7

| File | Lines |
| --- | ---: |
| `ring-of-fix.ts` | 9 |
| `route-picker.ts` | 92 |
| `run-options.ts` | 99 |
| `run-stream-layer.tsx` | 211 |
| `run-tiles-map.tsx` | 39 |
| `sample-outlines.ts` | 57 |
| `sampled-places.ts` | 72 |
| `seen-runs.ts` | 26 |
| `set-opacity.ts` | 70 |
| `slide-address-check.tsx` | 51 |
| `slide-areas.ts` | 28 |
| `slide-brightness.ts` | 59 |
| `slide-coverage.ts` | 167 |
| `slide-export-menu.tsx` | 146 |
| `slide-load.ts` | 77 |
| `slide-notice-list.tsx` | 189 |
| `slide-notices.ts` | 41 |
| `slide-stage.tsx` | 1199 |
| `stage-ai-reading.tsx` | 47 |
| `stage-cell-type-bar.tsx` | 74 |
| `stage-cells-grid.tsx` | 188 |
| `stage-click-pick.ts` | 57 |
| `stage-coach.tsx` | 48 |
| `stage-comments.tsx` | 117 |
| `stage-compare.tsx` | 23 |
| `stage-display.tsx` | 279 |
| `stage-focus.tsx` | 97 |
| `stage-geometry.ts` | 245 |
| `stage-guided-card.tsx` | 206 |
| `stage-guided-view.tsx` | 127 |
| `stage-inspector.tsx` | 143 |
| `stage-issue-cards.tsx` | 298 |
| `stage-issues.ts` | 84 |
| `stage-measurement-card.tsx` | 61 |
| `stage-measurements.tsx` | 111 |
| `stage-minimap.tsx` | 532 |
| `stage-notices.tsx` | 143 |
| `stage-object-notes.tsx` | 156 |
| `stage-objects-panel.tsx` | 229 |
| `stage-open-state.tsx` | 16 |
| `stage-opening.tsx` | 19 |
| `stage-opinion-back.tsx` | 55 |
| `stage-opinion.tsx` | 513 |
| `stage-outline-editor.tsx` | 419 |
| `stage-outline-tools.tsx` | 228 |
| `stage-providers.tsx` | 18 |
| `stage-rail-button.tsx` | 37 |
| `stage-rail.tsx` | 77 |
| `stage-redraw-layer.tsx` | 184 |

## Part 8: the viewer screen, third part

Done on 2026-12-25. All 63 files were read whole, 7,549 lines. Line counts are those before the fixes. The tests of findings 62 to 67 were run on the code before the fixes and failed there. All counts come from the production build of the app with the fake API, and counts do not depend on the load of the Mac, which was between 3 and 14.

The two suspicions of part 7 about the opacity slider and the minimap are findings 62 and 63. In 60 frames of a pan all layout reads of the page together took 22 ms, so finding 63 is small. The loading and the error state of the comments tab were looked at in light and dark and are fine.

The numbers of finding 68 come from one profile before and one after, in a build that was not minified, at a load of about 5. The app tests of findings 69 to 76 were run on the code before the fixes and failed there.

### The suspicions of the first half

- Picks with thousands of review objects are not slow. With 5,000 cells in the task, collapsed into the sample chip, a pick took 24 to 47 ms until the next frame was done. The profile showed finding 68 instead.
- "Color by decision" is not a fault. With 5,000 cells drawn, `ObjectOutlines` took 70 ms for six decisions, against 61 ms with "Color by class", and an answer took 36 to 52 ms until the next frame was done.
- The double press on "Merge" is finding 69.
- An older undo cannot drop a newer edit, because only one undo message is on screen at a time and a newer one replaces it. This is from the code and the knowledge file on the undo toast.

### Looks right from the code

- A click on the head of the cells panel with a cell exactly below it picks nothing, and a click in the comment box keeps the picked cell. Both were run in the app.
- `useSampleCollapsed` and `useCellsBigEnough` draw again only when their answer changes, not on each camera change.
- `StageSlideMarks` moves its tags without a React render and lets go of its observer and its camera listener.
- `usePagedCells` stops its requests and closes the cells on unmount.
- Esc closes the whole slide peek and keeps the current object. This was run in the app.
- `useStageWheel`, `useStageDevices`, `useViewerKeys` and `usePanHide` let go of their listeners and timers.
- `runStillEngine` disposes its viewport once, also when the slide fails to open.

### Suspected, not shown

- A cell chunk that keeps failing is asked for again at each camera change (`show` in `SetCells`). Counting requests during a pan with a failing chunk would show it.
- The text for locked result sets in `ReviewResultSets` does not go through Lingui. The app is in English only, so nobody sees it today.
- A split or a merge in a review task does not wait for an outline that is still being saved, because only single edits are sent one after another. Holding that save and pressing "Merge" would show it.
- `TaskSlideCheck` shows an empty page while the task loads. Holding the task request would show for how long.
- The panel of a slide without a `tab` in the address may open on "Display" and move to "Objects" when the result sets arrive. Holding that request would show it.
- A comment on an object written as `T4.C1` may not fall back to the place of T4, because `thread-target.ts` splits only at the middle dot. A comment with such an ID on a cell that is not loaded would show it.
- `useStillObjects` joins all outlines into one text at each render of the still viewer. A profile with many regions would show the cost.

### Files read in part 8

| File | Lines |
| --- | ---: |
| `stage-result-cells.tsx` | 1,060 |
| `stage-review-fixes.ts` | 201 |
| `stage-review-objects.tsx` | 1,089 |
| `stage-review-outlines.tsx` | 217 |
| `stage-shape-edit.tsx` | 347 |
| `stage-slide-marks.tsx` | 259 |
| `use-review-cell-hover.ts` | 57 |
| `use-set-cell-hover.ts` | 97 |
| `use-unselect.ts` | 56 |
| `stage-start.tsx` | 23 |
| `stage-tab-counts.ts` | 34 |
| `stage-tips.tsx` | 99 |
| `stage-tool-link.tsx` | 26 |
| `stage-tools.ts` | 12 |
| `stage-type-picker.tsx` | 49 |
| `stage-viewer-keys.tsx` | 15 |
| `start-run-panel.tsx` | 278 |
| `start-task-with-slide.tsx` | 73 |
| `still-backdrop.tsx` | 61 |
| `still-engine.tsx` | 229 |
| `still-frame.ts` | 70 |
| `still-lifecycle.ts` | 147 |
| `task-membership.ts` | 6 |
| `task-slide-check.tsx` | 78 |
| `task-slide-redirect.tsx` | 75 |
| `thread-focus.tsx` | 79 |
| `thread-target.ts` | 51 |
| `tile-grant.ts` | 59 |
| `tile-hint.ts` | 47 |
| `tile-loading.tsx` | 187 |
| `tissue-scan.ts` | 121 |
| `tool-hint-text.ts` | 17 |
| `travel-signal.ts` | 36 |
| `travel.ts` | 111 |
| `type-bar-hidden.tsx` | 36 |
| `use-engine-area-nav.ts` | 95 |
| `use-missed-mode.ts` | 41 |
| `use-object-focus.ts` | 44 |
| `use-pan-hide.ts` | 80 |
| `use-project-class-list.ts` | 31 |
| `use-return-page.ts` | 28 |
| `use-run-stream.ts` | 228 |
| `use-score-hidden.ts` | 38 |
| `use-selection-class.ts` | 66 |
| `use-slide-areas.ts` | 17 |
| `use-slide-load.ts` | 56 |
| `use-stage-devices.ts` | 100 |
| `use-stage-wheel.ts` | 109 |
| `use-still-objects.ts` | 83 |
| `use-task-run-join.ts` | 119 |
| `use-tissue-scan.ts` | 62 |
| `use-undo-keys.ts` | 52 |
| `use-viewer-keys.ts` | 107 |
| `view-readout.ts` | 10 |
| `viewed-peek.tsx` | 215 |
| `viewer-access.ts` | 113 |
| `viewer-engine.ts` | 2 |
| `viewer-keys.ts` | 113 |
| `viewer-layout.ts` | 43 |
| `viewer-mode.ts` | 179 |
| `webgl.ts` | 28 |
| `whole-slide-button.tsx` | 31 |
| `workspace.ts` | 57 |

## Part 9: the drawing tools, first part

Read on 2026-12-25 by two agents, 52 files and 8,780 lines, the first 22 files by one and the other 30 by the next. The app tests of findings 100 to 105 failed on the code before the fixes.

### Checked and found sound

- Two brush strokes painted before the brush library has loaded are both kept. The app test for it passes on the old code too, so the fault of the outline tool that lost points was not shown here.
- Freehand, the rectangle, the ellipse and the brush keep their points outside React, follow one pointer and take a lost capture back.
- Markers and closed shapes are added to the newest document and not to the one last drawn.

### Suspected, not shown

- The arrow and marker layers go through all shapes on each camera frame. A profile with thousands of shapes would show the cost.
- Dragging one AI cell makes the whole list of outlines again on each move. When few are on screen the hidden list is now left alone, which was not measured.
- A long freehand or brush stroke makes its whole path again on each move. A stroke of 10,000 points would show the cost.
- `moveShape` in a loop when many shapes are dragged or nudged, `typeShape` and `promoteRunPiece` when many proposals are accepted, and `applyLiveChanges` still copy the list for each shape, as finding 119 did. They belong to part 10. A drag of 1,000 shapes would show the cost.
- The text tool and Smart select still build on the document as last drawn, as finding 109 did. They belong to part 10.
- The ruler is offered to someone who may only look, and its layer saves through `saved.apply`. Drawing one in a withdrawn task would show whether the server refuses it.
- "Delete group" also deletes locked shapes, and its label does not say that the shapes go with it. [ADR 0441](../adr/0441-the-layers-tree-is-view-organisation.md) (the layers tree is view organisation) says a lock guards against accidental edits on the slide, so this may be on purpose.
- "Hide overlays (A)" always names A, also when the person has set another key.
- `interchange.ts` import and export, `grouping-rules.ts` and `layerRows` are used by tests only. The export there writes a hole as a filled polygon, which nobody meets today.

### Files read in part 9

| File | Lines |
| --- | ---: |
| `ai-edit.ts` | 395 |
| `ai-layer.tsx` | 556 |
| `anchor-place.ts` | 60 |
| `anchor-words.ts` | 35 |
| `annotate-run.ts` | 15 |
| `annotate-task-api.ts` | 152 |
| `annotate-task.ts` | 196 |
| `arrow-layer.tsx` | 191 |
| `auto-layer.tsx` | 453 |
| `auto-run.ts` | 28 |
| `brush-layer.tsx` | 220 |
| `brush.ts` | 181 |
| `click-press.ts` | 121 |
| `count-layer.tsx` | 86 |
| `count-markers.ts` | 55 |
| `count-panel.tsx` | 63 |
| `document.ts` | 475 |
| `drag-layer.tsx` | 167 |
| `drag-shape.ts` | 69 |
| `freehand-layer.tsx` | 140 |
| `freehand.ts` | 63 |
| `history.ts` | 99 |
| `cell-type.ts` | 48 |
| `check-state.ts` | 49 |
| `class-keys.ts` | 28 |
| `classes.ts` | 95 |
| `clear.ts` | 63 |
| `comment-anchors.tsx` | 166 |
| `comment-bus.ts` | 92 |
| `comment-link-parts.ts` | 72 |
| `comment-links.tsx` | 15 |
| `comment-picking.tsx` | 25 |
| `comment-references.ts` | 57 |
| `comment-target.ts` | 166 |
| `conflict-preview.tsx` | 62 |
| `conflicts.ts` | 133 |
| `context-bar.ts` | 59 |
| `context-bar.tsx` | 244 |
| `context-extras.tsx` | 63 |
| `drawn-object-ids.ts` | 73 |
| `edit-reason.ts` | 14 |
| `elapsed-seconds.ts` | 22 |
| `geojson.ts` | 175 |
| `grouping-rules.ts` | 199 |
| `guided-check.ts` | 124 |
| `hints-once.ts` | 47 |
| `hit-test.ts` | 113 |
| `interchange.ts` | 632 |
| `layers-panel.tsx` | 268 |
| `layers-tree.ts` | 585 |
| `layers-tree.tsx` | 800 |
| `layers.ts` | 471 |

## Part 10: the drawing tools, second part

Read on 2026-12-25, 54 files. Line counts are those before the fixes. All 13 app tests in `e2e/annotation-tools-faults.spec.ts` failed on the code before the fixes and pass after them, in the production build with the fake API. The timings are of the functions alone in Node, with other work running on the Mac.

### Checked and found sound

- The save queue sends one change at a time, joins edits of the same shape, and keeps a shape that is edited or deleted while it is still being created.
- The outline of a small picture is made once for each set of points.
- The publishing of layer names, thread counts and references compares before it tells anyone, so a pan does not redraw the lists.
- The index for finding a shape under the pointer is made once for each document.
- The viewer is made new for each slide, so a chosen layer or an open thread does not reach the next slide.

### Suspected, not shown

- A create whose answer is lost on the network is sent again and could make the shape twice. A test against the real API that cuts the answer would show it.
- The app draws each picked shape and each of up to 2,000 corner points again on each camera frame. A browser profile of "select all" with thousands of shapes would show the cost.
- The search for the nearest two corner points of a picked shape compares all pairs, up to 2 million for 2,000 points, after each change. The same profile would show it.
- Saving thousands of deleted shapes takes one request each, one after the other.
- Taking a colleague's change clears my undo steps. This may be on purpose, because the steps hold whole documents.
- An answer of the cell typer that comes during a drag is overwritten by the end of the drag.
- A layer edit made in the few seconds before late layers arrive is lost, and a message says so.
- The text field of a label near the right edge is cut off.
- Splitting or merging a painted area drops its holes.
- `provenance.ts` is used by its test only.

### Files read in part 10

| File | Lines |
| --- | --- |
| `live-apply.ts` | 49 |
| `live-batch.ts` | 178 |
| `live-changes-text.ts` | 21 |
| `mark-spacing.ts` | 16 |
| `marks.ts` | 66 |
| `model-tier-choice.tsx` | 50 |
| `outline-shape.tsx` | 33 |
| `outline-thumb.ts` | 82 |
| `pin-layer.tsx` | 692 |
| `pin-references.ts` | 41 |
| `pin-registry.ts` | 29 |
| `pin-removal.ts` | 14 |
| `pin-thread.tsx` | 156 |
| `pins.ts` | 175 |
| `polygon-draft.ts` | 55 |
| `polygon-layer.tsx` | 300 |
| `promotion.ts` | 108 |
| `proposal-layer.tsx` | 55 |
| `proposals.ts` | 105 |
| `provenance.ts` | 87 |
| `reference-picker.tsx` | 105 |
| `reference-token-parse.ts` | 34 |
| `reference-tokens.ts` | 45 |
| `reshape.ts` | 240 |
| `result-objects.ts` | 202 |
| `runs.ts` | 83 |
| `save-queue.ts` | 319 |
| `save-transport.ts` | 171 |
| `saved-groups.ts` | 133 |
| `saved-shapes.ts` | 123 |
| `select-layer.tsx` | 474 |
| `select-tool.ts` | 827 |
| `shape-index.ts` | 48 |
| `shapes.ts` | 203 |
| `shift-refresh.ts` | 14 |
| `slide-export.ts` | 66 |
| `smart-layer.tsx` | 796 |
| `smart-status.ts` | 43 |
| `smart-typing.tsx` | 201 |
| `spatial-index.ts` | 121 |
| `split-merge.ts` | 74 |
| `stage-pointer.ts` | 176 |
| `stage-size.ts` | 27 |
| `target-composer.tsx` | 92 |
| `task-export.ts` | 158 |
| `text-layer.tsx` | 212 |
| `thread-home.ts` | 108 |
| `thread-popover.ts` | 92 |
| `use-ai-bridge.ts` | 12 |
| `use-live-guard.ts` | 71 |
| `use-proposals.ts` | 127 |
| `use-saved-annotations.ts` | 643 |
| `use-toast-once.ts` | 15 |
| `working-frame.tsx` | 29 |

## Part 11: the alternate renderers

Read on 2026-12-25, 20 files. Both renderers can only be chosen in the developer settings, so none of their faults is more than small. The browser runs used `CMU-1-Small-Region.svs` in SwiftShader, a production build and one run for each number, with a load of 4 to 17 on the Mac. All 29 golden tests of `render/routes-cmu1.spec.ts` pass after the fixes.

### Checked and found sound

- After a lost device the custom route sends everything again, and the render worker drops what came in between, so no old tile or layer is drawn.
- Setting the size of the canvas in the worker shows no empty frame. The resize test reads every frame.
- A slide change releases the tile textures, the decode workers and the overlay textures of both routes.
- A change of opacity, width or dash on the custom route changes a uniform only.

### What came of the suspicions of earlier parts

- Five were followed and are findings 206 to 210.
- "Submitting" does not stay on the next slide. In the app test the button said "Submit" there on the old code too. The lost failure message was found on the way.
- Splitting or merging a painted area drops its holes, and that is no fault. An AI region is stored as one outline, and a test in `test/annotation-split-merge.test.ts` asks for outer rings only.
- A note that is being written is lost when the window gets narrower than 768 px. `NarrowScreenGate` takes the viewer away and the text of `StageObjectNotes` is kept in the component only. This comes from the code and was not run. Proposed task: keep the viewer mounted behind the notice, with its shortcuts off, or keep the text outside the component.

### Suspected, not shown

- An answer of the cell typer that comes during a drag was not followed.
- The order of "next slide" before the neighbours are known, and comments written as `T4.C1`, were not followed.
- On a screen that needs more than 1,024 tiles the custom route may leave tiles out. A view of 4K at a pixel ratio of 1 with tiles of 256 px would show it.

### Files read in part 11

| File | Lines |
| --- | ---: |
| `custom-webgpu/culled-sets.ts` | 140 |
| `custom-webgpu/custom-webgpu-route.ts` | 969 |
| `custom-webgpu/gpu-constants.ts` | 21 |
| `custom-webgpu/index.ts` | 47 |
| `custom-webgpu/label-glyphs.ts` | 217 |
| `custom-webgpu/mipmaps.ts` | 40 |
| `custom-webgpu/overlay-buffers.ts` | 85 |
| `custom-webgpu/protocol.ts` | 164 |
| `custom-webgpu/render-host.ts` | 214 |
| `custom-webgpu/renderer.ts` | 798 |
| `custom-webgpu/shaders.ts` | 422 |
| `custom-webgpu/tile-selection.ts` | 109 |
| `custom-webgpu/vector-instances.ts` | 270 |
| `deck-webgpu/availability.ts` | 23 |
| `deck-webgpu/buffer-limit.ts` | 60 |
| `deck-webgpu/deck-webgpu-route.ts` | 662 |
| `deck-webgpu/index.ts` | 29 |
| `deck-webgpu/loop-data.ts` | 25 |
| `deck-webgpu/rgba.ts` | 20 |
| `deck-webgpu/wgsl-dash-extension.ts` | 220 |

## Second opinion on the fixes

Gemini 4 Carbon read the engine part of the changes from v0.133.4 to `01171e4d` on 2026-12-25, and each claim was checked in the code. Findings 180 to 183 come from it. The web part was not read, because the quota ran out.

Still open, not measured:

- `access/tile-access.ts`: once a token is stale, each tile request asks for a new one after every failure. Requests at the same moment share one, so the effect is small.
- `overlay/draw-style.ts` and `overlay/lod.ts`: cells below the cutoff that are smaller than 2 pixels are drawn at full strength in the density picture instead of half.
- `sam/inference-engine.ts`: the graphics card is only watched for a loss after both models have loaded, and a request in the short time before a failed start is known gets the wrong message.
- `learner/type-learner.ts`: after `forget`, `predict` answers from the old model until the next `train`. Not checked whether the app does this.
- `pixel-source/tiff/directory.ts` and `tiff-source.ts`: only the tile offsets are reset after a failed load, not the byte counts, and a probe may read a level before its offsets are there. Both plausible, not confirmed.

## Second opinion on the web half

Gemini 4 Carbon read the web half of the changes up to `01171e4d` and made 15 claims. Each was tried on `8bbad2d0` first. Browser tests ran against the dev server with the fake API, one worker. Findings are numbered from 211.

| No. | Severity | Place | What is wrong and how to repeat it | Before | After | What was done |
| --- | --- | --- | --- | --- | --- | --- |
| 211 | serious | `viewer/annotate-task-panel.tsx`, claim 1 | A slide is checked although the last confirmation was refused. Press D, press Mark slide checked, and let the confirmation fail with 503. An edit made while the check waits is sent beside or after it. | The check is sent after the refused save, and before the later edit | The check stops and says that the last change was not saved. A later edit is saved first | Fixed with one ordered queue in `annotations/ai-saves.ts`. |
| 212 | serious | the same place, found while testing claim 1 | A shape drawn right before Mark slide checked is still in its own save queue when the check is sent. | `check` is sent and `objects` is not | `objects`, then `check` | Fixed. The queue also waits for the drawn shapes and stops when one was not saved. |
| 213 | medium | the same place, claim 3 | Undo of a saved split leaves the new part in the object list and in the counts. | 7 rows | 6 rows | Fixed. A removed part leaves the cached layer. |
| 214 | serious | `annotations/ai-edit.ts`, claim 4 | Retype C1 to Lymphocyte, which is refused, and to Mitosis before the answer. Undo then saves the refused Lymphocyte. With an undo waiting behind the refused change, an untouched cell gets an edited copy. | Undo gives Lymphocyte, and 2 requests | Undo gives Tumor, and 1 request | Fixed. Later edits move onto what the server has. A refused edit goes to Redo when no later edit touched the same cell, so a drawn outline is not lost. |
| 215 | medium | `viewer/annotate-task-panel.tsx`, claim 5 | D twice quickly in the guided check confirms one cell. D right after a retype sends a confirmation for the retyped cell. | 1 of 2 cells, Confirm enabled | 2 of 2 cells, Confirm disabled | Fixed. A waiting save counts as the state of the cell. |
| 216 | medium | `annotations/smart-layer.tsx`, claim 2 | Outline a cell and start another model, or press Start the model, before Accept. The outline is deleted. | 0 proposals | 1 proposal, and Accept saves it | Fixed. The found outlines no longer belong to the closed session. |
| 217 | medium | `query-client.ts`, claim 8 | A submitted slide stays To review in the slide list and is not counted, because the list is not asked for again. | The list stays valid | The list is out of date after a submit | Fixed, with a test in `test/query-client.test.ts`. |
| 218 | medium | `screens/viewer/lazy-embedding-features.ts`, claim 11 | One failed load stops the learner on that slide for good. | 1 load, every later call fails | The next call loads again | Fixed, with a test in `test/lazy-embedding-features.test.ts`. |
| 219 | small | `shell/global-shell.tsx` and the kit's `app-shell.tsx`, claim 13 | In a narrow window the sidebar over the page stays open on a link to the page that is open, and Tab goes into the page under it. | The sidebar stays, the page takes the focus | The sidebar closes, the page is inert while it is open | Fixed, with two tests in `e2e/narrow-window.spec.ts`. |
| 220 | medium | `viewer/use-run-stream.ts`, now `viewer/run-stream-layers.ts`, claim 7 | A block of a live model run that was drawn before a block of 500 cells arrived keeps full outlines while the others turn to dots. A run of five blocks with 300 cells each never turns to dots. | No detail level for the early block, and none for the five blocks | All blocks of a run share one level, counted over the whole run | Fixed, with two tests in `test/run-stream-layers.test.ts` that fail with the old rules. No frame times were measured. |

Findings 211 to 215 are covered by `e2e/annotate-save-order.spec.ts`, where all eight tests fail without the fix, and by `test/ai-saves.test.ts`. Finding 216 is covered by `e2e/smart-select.spec.ts`.

Claims that were wrong:

- The last part of claim 13 (Escape in a menu of the top bar also closes the sidebar): a browser test passed on the old code and is kept.
- Claim 15 (state set after the coverage effect ended): read in the code, not tested. The stage is made new for each slide, so the late call reaches a component that is gone. A change missed between render and subscription is drawn with the next change of the seen area.
- Claim 6 (a stale version after a failed save): no request of the API lowers the version of a copy, so a version that is too high cannot stay. The new queue reads the version from the cached layer and keeps none of its own.
- Claim 12 (an outline jumps after Space during a drag): read in the code, not tested. The outline keeps its distance to the pointer, and the pan moves the slide with the pointer. A press on an edge adds a point with or without Space.
- Claim 14 (Try again in the comments shows no loading): a browser test passed on the old code, because a query without data goes back to loading when it is asked again.

Still open:

- Claim 10 (an encode started by hover makes a click wait): `promptHeld` in `smart-session.ts` does start the encode without waiting for a free model. How long a click then waits was not measured, so nothing was changed.
- Claim 9 (extra renders in compare): the first render of a new slide does read the compare state of the slide before it, and a layout effect corrects it before the browser paints. The cost of the second render was not measured, so nothing was changed.
- The second half of claim 2 (no message when the model fails to load again after Start the model), the projects with more than 200 slides in claim 8, and the stopped workers in claim 11.
- In a window 1280 pixels wide, the side panel covered the Accept button of the proposals bar after the model was changed to Best. Seen once in a test, not looked into.

## The last open points

Done on 2026-12-25 on top of `54b7f0c1`. Browser tests ran against the dev server with the fake API, one worker. Findings are numbered from 221.

| No. | Severity | Place | What is wrong and how to repeat it | Before | After | What was done |
| --- | --- | --- | --- | --- | --- | --- |
| 221 | medium | `viewer/live-top-bar.tsx`, now with `viewer/slide-steps.ts` | The place of a slide in its list changes after opening, and E or Q pressed before the server's answer follows the other order. Hold the answer of `neighbours` back and press E twice. This is PILOT-125 (the place of a slide does not change after opening). | A number that changes, and a step in the app's own order | No number until the final one, with its room kept, and two steps in the server's order | Fixed. Presses wait in order, each for the answer of the slide it starts from. When the answer fails after its three retries, the app's own order is used. `e2e/slide-place-settled.spec.ts`, three tests, fails without it. |
| 222 | small | `annotations/comment-anchors.tsx` and `annotations/pin-layer.tsx` | A comment mark whose place is off the stage stays a button, cut off by the stage, so Tab can reach it unseen. The accessibility check counts it as covering the Pan button. Open Review at 1280 by 800, decide T5, and press L with the comment on T1·C145 to the left of the stage. | The mark lies at 26 to 56 px, over the Pan button at 6 to 44 px, and leaves it 19.5 px | The mark is hidden | Fixed. `e2e/stage-controls-free.spec.ts` checks it, `test/mark-on-stage.test.ts` the rule, and `e2e/decision-undo.spec.ts` no longer puts the ruler away before the accessibility check. |
| 223 | medium | `viewer/use-decision-undo.ts`, now with `viewer/notice-place.ts` | The Undo notice after a decision lies on the controls at the foot of the stage for 4 seconds. Decide T5 in Review at 1024 by 720. | Covers a control at 1024 px with both tool layouts and at 1280 px with the tools at the bottom | Covers none at 1024 and 1280 px, in Review and Guided, with both tool layouts | Fixed. The notice sits above that row and moves up when a control is in its way. `e2e/undo-notice-place.spec.ts`: three of the four Review tests fail without it. |
| 224 | medium | `aiseg/smart-session.ts`, second half of claim 2 | A restart of the smart select model that fails says nothing. Let two starts fail and press Start the model. | An empty status line | "Not loaded" with Start the model again | Fixed. `e2e/smart-restart-fails.spec.ts` fails without it. |
| 225 | small | `aiseg/smart-services.ts`, rest of claim 11 | After a failed model is replaced, its patch reader worker stays alive while another tool still holds it. The model worker itself was already stopped. | Closed 0 times | Closed once, when the new model is made | Fixed. `test/failed-services-stop.test.ts` fails without it. |
| 226 | medium | `viewer/live-top-bar.tsx` and `viewer/use-slide-load.ts`, rest of claim 8 | In a project with more than 200 slides, a slide past the first 200 has no name and no submitted state in the slide list and is not counted. | "Slide 2" and no state | Its name, Submitted, and 1 submitted | Fixed. The viewer reads every page, in `viewer/project-slide-rows.ts`. `e2e/many-slides-project.spec.ts` fails without it. |
| 227 | medium | `annotations/context-bar.tsx` | With Best chosen in Smart select, the bar with Discard and Accept is wider than the stage, and the side panel lies on Accept, so only the Enter key accepts. Outline a cell at 1280 by 720 and choose Best. | The bar is 1,046 px wide on a stage of 888 px, and Accept starts at 1,021 px where the stage ends at 940 | The bar takes a second row and Accept can be pressed | Fixed. `e2e/proposals-bar-fits.spec.ts` at 1024 and 1280 px. The same steps at 1280 px failed without it. |

For finding 222 every control of the stage was checked at 25 points each, at 1024, 1280 and 1440 px wide and 720 and 900 px high, with the tools at the side and at the bottom, with Pan and with the ruler. No control lies on another. Marks on the slide itself were left out.

Claims that were measured and dropped:

- Claim 9 (extra renders in compare): in a production build a pan of 60 moves published the compare state once, in 0.5 to 0.6 ms, three times out of three, with 16 to 23 ms of script for the whole pan. While zooming most publishes took 1 to 1.4 ms and the longest seen 2.6 ms. The state of the last slide is corrected before the browser paints, so nobody sees it.
- Claim 10 (an encode started by hover makes a click wait): simulated in Node with an encode of 900 ms and a prompt of 40 ms, not measured with the real model. After another tool pushed the patch out, a click 300 ms after the hover takes 640 ms on the same patch and 1,540 ms on another one, against 940 ms without the hover. The hover helps the likely click and costs the other one once, so it stays.

With findings 221 to 226 in place the golden run again gave 127 passed, 2 skipped and 3 failed, with the same three names and the same pixel counts of 517, 2,148 and 1,200 as on the untouched source.

## The walk on the deployed app

Walked on 2026-12-25 on v0.136.1 at 1440 by 900 in Chrome on the owner's Mac, with the agents' own account.

| Slide | Stage visible | Zoom in, 95th value and worst frame | Pan, 95th value and worst frame |
|---|---|---|---|
| Scanner format comparison, 131,072 by 100,352 pixels | 548 ms | 16.7 ms, 33 ms | 16.7 ms, 17 ms |
| Sentinel node metastasis study, 130,546 by 57,440 pixels | 354 ms | 16.7 ms, 33 ms | 16.7 ms, 17 ms |

The second slide shows empty glass at the place of the zoom, so its frames say less than those of the first. "Stage visible" is the time until the stage element shows, not until the tissue is sharp.

A review was opened on a slide of 91,136 by 68,096 pixels. The object stays selected in Guided, Q goes to the slide before, and E on the last slide stays there. No console error and no failed request.

In Review a decision with X was saved, undone with the undo key, and gone after a reload.

Not walked on the deployed app: drawing an outline and submit.

228. Low. J and Shift+J did nothing in Review, only in Guided. They now step through the objects of the list in both modes. Test: `review-step-keys.spec.ts`.
