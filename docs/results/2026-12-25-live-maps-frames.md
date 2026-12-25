# The maps and the swipe line in the live viewer, frames while panning

PILOT-130 (the live viewer draws the density, confidence and agreement maps and the swipe line). Measured on 2026-12-25 on the owner's Mac (Apple M4, Metal) in headless Chrome, a 1440 by 900 window, the Viv route, the development build of the app with the fake API.

## Method

The cell set has 1,224,058 cells, the size of the largest showcase set (slide test_001). The cells and their scores are generated, the slide is the small local test slide, and the summary holds 15.8 MB when gzipped. This measures the drawing of a map made from that many cells. It does not measure tiles of the real showcase slide. Each row is four drag pans of 60 mouse moves. Frame times come from a `requestAnimationFrame` loop in the page and long tasks from a `longtask` observer, as in [the pan test of the large cell set](2026-12-14-large-cell-set-pan-frames.md).

## Numbers

| Zoom | View | Frames | Median | Worst | Long tasks |
|---|---|---|---|---|---|
| Start view | Objects only | 285 | 16.7 ms | 16.7 ms | 0 |
| Start view | Confidence map | 266 | 16.7 ms | 16.7 ms | 0 |
| Start view | Cell density | 274 | 16.7 ms | 16.7 ms | 0 |
| Start view | Swipe between two sets | 282 | 16.7 ms | 16.7 ms | 0 |
| After a 900 px wheel zoom | Objects only | 285 | 16.7 ms | 16.7 ms | 0 |
| After a 900 px wheel zoom | Confidence map | 266 | 16.7 ms | 16.7 ms | 0 |
| After a 900 px wheel zoom | Cell density | 275 | 16.7 ms | 16.7 ms | 0 |
| After a 900 px wheel zoom | Swipe between two sets | 275 | 16.7 ms | 16.7 ms | 0 |

The next table is the same method in a review task (as a reviewer of RT-14, the second round on the CAMELYON model), with the outlines of the generated set of 1,224,058 cells switched on beside the task's own objects. The cells in view were 4,624 outlines. The agreement views colour the regions of the task, which are 6 here, so they measure the view over a large set and not a large number of coloured regions.

| Zoom | View | Frames | Median | Worst | Long tasks |
|---|---|---|---|---|---|
| Start view | Objects only | 246 | 16.7 ms | 16.7 ms | 0 |
| Start view | Agreement, AI and reviewed | 243 | 16.7 ms | 16.7 ms | 0 |
| Start view | Agreement between reviewers | 243 | 16.7 ms | 16.7 ms | 0 |
| Start view | Swipe, set under review and others | 244 | 16.7 ms | 16.7 ms | 0 |
| After a 900 px wheel zoom | Objects only | 244 | 16.7 ms | 16.7 ms | 0 |
| After a 900 px wheel zoom | Agreement, AI and reviewed | 244 | 16.7 ms | 16.7 ms | 0 |
| After a 900 px wheel zoom | Agreement between reviewers | 244 | 16.7 ms | 16.7 ms | 0 |
| After a 900 px wheel zoom | Swipe, set under review and others | 243 | 16.7 ms | 16.7 ms | 0 |

A map was ready 5.8 to 8.1 s after the click. That includes generating the 1.2 million cells again and passing them into the page as text, which a real request does not do, so it is an upper bound and not a load time.

## What loads

A map reads only the cell summary (place, class and score of each cell), which the viewer already reads to draw a set. The browser keeps it in its cache. No outline chunk is loaded for a map. The grid has at most about 512 cells a side and is made in a worker.

## Limits

- On the deployed app (v0.138.0, slide test_001, 1.2 million cells, Chrome on Metal at 1440 by 900), a 180 step drag held 16.7 ms median, 95th percentile and worst with objects only, the confidence map and the cell density. The maps were ready 1.3 and 1.8 s after the click. Slide test_001 has one result set, so the swipe was measured on v0.139.0 on Philips-4 (5,719 cells against a tumor region) and the review swipe, the agreement of AI and reviewer and the density on CMU-1-Small-Region (1,418 cells, 6 answers). Each held 16.7 ms median and worst at the start view and after four wheel notches. The agreement between reviewers was off there, because the task has one reviewer.
- Headless frame times do not show GPU time the way a real window does.
