# Holes and parts on the slide

- Date: 2026-12-26
- Backlog: PILOT-135 (the slide shows the holes and all parts of an AI region)
- Commit before: `d2837bf7`
- Machine: the owner's Mac, Node 26 and headless Chrome on SwiftShader. A release check ran at the same time, with a load average between 7 and 11 during the kept runs, so old and new code ran in turns.

## What was found first

The engine already took hole starts. VIEW-050 (polygons with holes in overlay batches) had added them to the batches, the triangulation, the outlines, the level of detail, the culling and the custom WebGPU instances on 2026-11-04. ADR 0108 (overlay layers as typed data over deck.gl) still said that holes were not supported. What was missing sat above the batches. The object drawing took one ring for an object, the regions of a result set came without `whole`, and the screens drew and picked with the first outer ring.

## What changed

- `DrawnObject` and `AgreementObject` take optional `parts`. Each part is a ring with holes and becomes one polygon of the batch. The dot of a small shape with a hole sits at the centre of its outer ring.
- The API sends `whole` for the regions of a result set and for added regions. The outlines of a split region in a disagreement also carry `whole_parts`, one entry for each part, because a split draws every part on its own.
- `apps/web/src/annotations/shape-parts.ts` turns `whole` into parts and answers inside, area, extent and path for every screen.

## 100,000 plain polygons

`test/overlay/plain-polygons-bench.ts` draws 100,000 objects with 14 corners each, nine rounds a run. The table has the medians of the three runs of each version that ran in turns.

| Step | Before | After |
|---|---|---|
| Group the objects and build the batch | 110.6, 113.4, 103.2 ms | 107.3, 102.9, 112.0 ms |
| First build of the deck.gl layers | 31.9, 34.6, 29.7 ms | 32.9, 30.1, 34.5 ms |
| Layers after a camera step | 2.8, 2.9, 2.9 ms | 3.3, 2.8, 2.9 ms |
| Custom WebGPU instances | 252.0, 243.8, 233.8 ms | 233.3, 245.2, 248.0 ms |
| Typed data, batch and instances | 104.80 MB | 104.80 MB |
| Memory kept by one drawn layer | 27.22 MB | 27.22 MB |

The positions, starts, colours, hole starts, triangle indices and WebGPU instances of both versions have the same SHA-256, so the GPU gets the same bytes.

`browser/overlay-indices.spec.ts` at 100,000 octagons in Chrome, five repeats a run. The first repeat of each run includes the shader compilation.

| Step | Before | After |
|---|---|---|
| Build the batch, median | 36, 35, 34 ms | 35, 37, 36 ms |
| Layer update, median | 12, 11, 13 ms | 12, 12, 12 ms |
| First frame with the new layer, median | 22, 23, 23 ms | 22, 22, 23 ms |

The differences are smaller than the spread between two runs of the same code, so plain polygons are as fast as before. This is the software renderer. TODO: the frame time on a hardware GPU was not measured.

## Golden images

`viv-overlay-whole-shapes` shows a ring with an island in its hole, a region of two parts of which one has a hole, and a dimmed, dashed region with two holes, over CMU-1.svs.

| Route | Pixels that differ from the golden image | Limit |
|---|---|---|
| Viv | made from this route | 0.1% |
| deck.gl WebGPU | 0.000% | 0.1% |
| Custom WebGPU | 0.087% | 0.1% |

The pixels that differ in the custom route sit on the corners of the outlines, on outer rings and holes alike, as they do for the older overlay images. A first version of the scene with more corners was at 0.113%, so the scene got fewer corners and the limit stayed. No older golden image changed.

## What does not follow the whole shape

- The outline editor shows the points of the first outer ring only. Holes and other parts stay drawn on the slide and are kept when the outline is saved, as before.
- The ID tag, the check mark in the peek and the comment pin sit at the corner of the first part, so that they touch a shape and do not float between two parts.
- Cells are single rings in the cell chunks, so the streamed nuclei scene has nothing to draw as a hole.
