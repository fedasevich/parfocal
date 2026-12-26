# Result: the path of an annotation from the first stroke to a frozen dataset, reread

- Date: 2026-12-26
- Backlog: PILOT-134 (the path of an annotation from the first stroke to a frozen training dataset is reread line by line)
- Kind: code review with tests
- Commit: read at `9c9bebe3`, fixed in the commits of this task after it
- Environment: MacBook, local Postgres on port 5432 and local MinIO, Chrome through Playwright with the fake API, no cloud service touched
- Data: made-up shapes, seeded random strokes and the synthetic fixtures

## Question

Does a drawn, edited or accepted shape reach the training dataset in the same place, with the same area, holes, parts, class and count, and can work be lost on the way?

## Method

An independent reader (`apps/api/tests/independent_export_reader.py`) opens every export format and compares it with the geometry PostGIS holds. Seeded strokes went through the brush and freehand code and shapely checked each result. The rest was read function by function. Every fix below has a test. The tests were run against the old source and failed there, apart from the ones named at the end of "What is left".

## Results

For 13 saved shapes (a hole, several parts, the slide edge, half a pixel, x 180,000, no class, a region of interest, a cell outline, moved, confirmed, retyped and split ones) the dataset, GeoJSON, Parfocal JSON and FlatGeobuf hold the same place, area, holes, parts and count as PostGIS. Deleted shapes are left out. The faults were before the export, in what got saved.

### Serious, fixed

1. A region with a hole or several parts lost them when a person changed it. Repeat it by retyping, deleting, moving, merging or splitting such an AI region in an annotate task, or by redrawing, merging or splitting it in a review task, also when the person leaves the changed outline for the next object. The app sent only the first outer ring. Accepting a region was never affected, because the server copies the stored geometry.
2. The same loss happened when an owner or adjudicator redrew a region in the disagreement queue, and when they pressed Undo after settling a new outline.
3. Undoing a merge or a split in a review task deleted the types and outlines the reviewer gave before it.
4. The author or an owner could change or delete a shape of an annotate task through `/api/slides/{slide}/annotations/{id}`, also on a signed-off slide, with no reason and no log line. The dataset changed silently. The route now answers 403.
5. A painted map stopped saving. One class map reached 28,903 points after 100 strokes, over the old limit of 20,000, so every later stroke was refused and gone after a reload.
6. An outline that crosses itself was refused by the server, stayed on screen and was gone after a reload. 24 of 400 shaky freehand strokes did that, and so does any figure of eight.
7. Shapes could be in the dataset and invisible on the slide: a cell part made by a split, a cell outline and a region stored as a polygon with a hole.
8. One AI cell imported as a point made the AI list of an annotate task answer 500, so no AI object of that slide could be checked.

### Medium, fixed

9. The dataset wrote a point cell as `[[p, p]]`, which is no valid polygon. It is a Point now, and the patch export counts it under points and not as a drawn cell.
10. The reviewed layer export and the consensus export left point cells out.
11. The slide export of an annotate task gave confirmed AI objects no class name, while the dataset did.
12. 7 of 294 painted shapes at x 150,000 and high zoom crossed themselves after rounding and were refused.
13. A colleague's change in a shared task emptied my undo history.
14. When an edit met a conflict while a newer edit of the same shape waited, two conflicts opened and "Keep mine" could save the older one.
15. The warning before closing the page ended when the slide view closed, also while a save was still being retried.
16. An ended session (401) counted as a refused save, so the drawing was dropped. It is retried now.

### Small, fixed

17. The thread list did work for threads times messages.
18. `docs/reference/route-access.md` was out of date since PILOT-133 (other people and hidden scores out of exports). No guard was lost.

### Numbers

| What | Before | After |
|---|---|---|
| Points in one class map after 100 strokes of 60 samples | 28,903 | 18,175 |
| Points after 200 strokes | not measured | 36,297 |
| Time of the last of 100 strokes | 10.4 ms | 13.0 ms |
| Time of the last of 200 strokes | not measured | 25.2 ms |
| Point limit of one shape | 20,000 | 100,000 |
| Painted shapes that cross themselves, of about 2,340 | 7 | 0 |
| Shaky freehand strokes saved as invalid shapes | 24 of 400 | 0 of 3,000 |

The 3,000 strokes of the last row come from a second, shakier generator. 444 of them were saved as more than one outline. Loops under 2% of the largest one are dropped.

| Shapes on the slide | One step of a vertex drag | Finding the shape under the pointer | A colleague's change with 50 undo steps |
|---|---|---|---|
| 500 | 0.02 ms | 0.04 ms | 1.8 ms |
| 5,000 | 0.24 ms | 0.01 ms | 19.6 ms |
| 20,000 | 0.95 ms | 0.01 ms | 82 ms |

These are times of the document code in Node, not of drawing on screen.

### Existing data

- Dataset files frozen earlier do not change.
- A region with a hole that was retyped, moved, merged, split or redrawn before this fix is stored without the hole. Its area is too large until somebody restores it. How many exist in the deployed app was not checked. TODO.
- A dataset frozen again from the same task changes only for point cells, from an invalid polygon to a Point.
- Slide exports made earlier lack the class names of confirmed AI objects.

## Drawing holes on screen

Built later the same day under PILOT-135 (the slide shows the holes and all parts of an AI region), see [the result](2026-12-26-holes-on-the-slide.md). The text below is the state before it.

Not built. An AI region with a hole is still drawn as its first outer ring, and its other parts are not drawn ([ADR 0108](../adr/0108-overlay-layers-as-typed-data-over-deck-gl.md), overlay layers as typed data). The work has three parts.

- The API sends the flat outer ring in three places: the regions of a result set (`result_sets.py`), the review objects and the disagreement outlines. The last two now also send `whole` when a shape has holes or parts. The first does not.
- The engine keeps one ring per polygon in `PolygonBatch`. Hole starts touch the batch builder, the triangulation in `overlay/deck/binary-data.ts`, the WebGPU instances, the level of detail, the culling grid and the streamed nuclei scene, with their golden images.
- These screens build shapes or hit tests from the outline: the viewer regions (`stage-geometry.ts`, `result-cell-pick.ts`), the review stage (`stage-review-objects.tsx`, `stage-review-outlines.tsx`, `stage-click-pick.ts`), the peek (`viewed-peek.tsx`), the maps, marks and comment reach, the disagreement stage (`object-stage.tsx`, `reviewer-outlines.ts`), compare outlines and the AI layer of annotate tasks (`ai-layer.tsx`, `hitCell`). A click inside a hole picks the region today.

It is a task of its own, and the engine part is the larger one.

## What is left

- A person who redraws a region keeps a hole they cannot see, because holes are not drawn.
- A point cell in a review task has no place on screen, because its outline is empty there. It can be answered but not shown.
- Opening the outline tool on a review region reduces it to 32 points, also when one point moves. On 200 made-up regions of 200 points the area changed by 0.51% in the middle case and 1.73% at most.
- The review edit route has no version, so two tabs of one reviewer overwrite each other.
- Changes in a second tab of the same person show only after a reload. An edit there gives a conflict, so nothing is lost.
- Undoing the deletion of a colleague's shape makes a new object with a new number and me as author, and its comments keep the old code.
- The slide export of a task holds the shared layer and not the untouched AI objects. With `result_set_id`, which only the API offers, it holds an AI object and its edited copy both.
- Shapes outside the slide are accepted.
- Each brush stroke sends the whole map and stores a full version of it.
- Marking a slide unchecked takes no task lock, so it can cross a sign-off at the same moment. Found by reading, not repeated.
- Review edits from before migration 0143 have no versions, so undoing a merge cannot bring those back.
- The refusal of a crossing drag and the page warning have tests that need new code, so they could not be run on the old source. The retry after a 401 is tested as a rule and not through a real sign-in. The thread list change has no speed test.

## Files read

- API, whole or nearly: `annotations.py`, `annotate_layer.py`, `reviewed_layer.py`, `training_exports.py`, `annotation_exports.py`, `dataset_versions.py`, `patch_exports.py`, `annotate_import.py`, `review_edit_history.py`, `slide_threads.py`, `threads.py`, `shape_keys.py`, `review_locks.py`, `outlines.py`, `drawn_sources.py`, `annotate_sign_off.py`, `reviewed_export.py`. In part: `ai_outlines.py`, `review_objects.py`, `disagreements.py`, `disagreement_queue.py`, `outline_settling.py`, `reviewed_nuclei.py`. In the ingest worker, the mask part of `patch_export.py`.
- Web: the save queue, transport, conflicts, history, live changes, saved shapes, AI edit and AI saves, brush, freehand, polygon draft, reshape, split and merge, select tool and layer, AI layer, the annotate task panel, the review stage files, the outline tools, the disagreement drawing files and the export dialogs.

## Files not read

- `polygon-layer.tsx`, `drag-layer.tsx`, `text-layer.tsx`, the smart select, auto, count and pin layers and `use-proposals.ts`. The viewer reread of 2026-12-24 covered them.
- The dataset screen `dataset-screen.tsx` was only searched for state, counts and plural texts. `dataset-filters.ts` was read.
- The engine's overlay drawing code was only searched for how it uses rings.
