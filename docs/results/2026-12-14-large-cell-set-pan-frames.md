# Panning a 1.2 million cell set, frames before and after

PROTO-270 (panning a large cell set keeps a steady frame rate). Measured on 2026-12-14 on the deployed app, slide test_001 with its 1,224,058-cell set, signed in as agent-walk. Headless Chromium on the owner's Mac with Metal, a 1440 by 900 window, the Viv route. Each row is four drag pans of 60 mouse moves sent by Playwright. Frame times come from a `requestAnimationFrame` loop in the page, and long tasks from a `longtask` PerformanceObserver.

## Before, v0.121.0

| Zoom | Drawn | Resident chunks | Median frame | Worst frame | Long tasks |
|---|---|---|---|---|---|
| Whole slide | density | 0 | 16.7 ms | 33.3 ms | 0 |
| 2x | outlines, 161,279 cells | 108 | 16.7 ms | 200 ms | 4, 796 ms in all |
| 5x, 14x, 38x | outlines, 175,243 cells | 116 | 16.7 ms | 16.7 ms | 0 |

The pans at 5x and above stayed inside chunks that were already resident. A CPU profile of a 2x pan showed two long tasks of 199 and 215 ms. Most of the time, 336 ms, went to `setObjects`, which rebuilds all resident cells through `drawObjectOverlays`, and 126 ms to the deck layer update. This ran once for every batch of eight chunks that arrived.

## After, v0.121.1

| Zoom | Drawn | Resident chunks | Median frame | Worst frame | Long tasks |
|---|---|---|---|---|---|
| Whole slide | density | 0 | 16.7 ms | 16.7 ms | 0 |
| 2x | density | 0 | 16.7 ms | 16.7 ms | 0 |
| 5x, 14x | outlines, 41,942 cells | 38 | 16.7 ms | 16.7 ms | 0 |
| 38x | outlines, 41,942 cells | 38 | 16.7 ms | 33.3 ms | 0 |

Long pans at 5x, 10x and 19x, about 1,100 px per drag, loaded new chunks and logged no long task.

## Limits

Headless frame timing does not show GPU time the way a real window does, and the owner's own machine was not measured. Each chunk with fewer than 500 cells draws its own outlines where the renderer would otherwise use dots, because level of detail is chosen per overlay.
