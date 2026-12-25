# 0398. Every viewer screen draws the slide through one engine stage

- Date: 2026-11-17
- Status: Accepted
- Deciders: Yurii Fedas
- Backlog: VIEW-074 (every viewer screen draws the real slide through one engine stage). Builds on [ADR 0129](0129-the-prototype-moves-into-react-as-the-design-source.md) (the prototype moves into React as the design source).

## Context

On 2026-11-17 the owner opened a review task's slide on the deployed app and saw a blurred broken picture with outlines floating over it, buttons that did nothing, tools that did not act on the slide and a slide that would not pan. The full viewer, guided review, annotate, annotate task and compare screens came over from the prototype. They draw `SlideStill`, a fixed photo from `/mock-assets/` with outlines placed in that photo's coordinates, and use the Viv engine only as an optional backdrop behind it. The photo is not deployed. The real engine stage (`viewer/slide-stage.tsx`) already pans, zooms, measures, comments and annotates on the real slide, but only on the separate `/live` route. Two viewers meant every fix landed in one and not the other.

## Options

1. Keep `SlideStill` and make its backdrop sturdier, so the photo never shows. Tools and outlines stay in photo coordinates and still miss the real slide.
2. Put every slide screen on the one engine stage, with the mock's frame around it (the live top bar and stage inspector), and rebuild each screen's own parts (decision buttons, object list, guided steps, compare) as cards and layers that act through the stage's engine.

## Decision

Option 2.

- `viewer/engine-viewer.tsx` is the one viewer screen. The `/live`, full viewer, guided review, annotate and annotate task routes all render it. Each keeps its prototype screen only when a prototype `scene` is in the address, which only the prototype gallery and Storybook links set.
- Guided review is the same stage with the objects card in guided mode: one object at a time, a decision moves to the next open object, and the camera flies to each object that has an outline.
- The stage takes screen parts through one narrow slot (`extras` on the inspector link), which receives the stage's engine and module. Review objects, decisions and the start camera from a deep link live there, outside `slide-stage.tsx`.
- Review objects are drawn on the real slide only when they carry an outline in slide pixels. An object without one is listed and can be decided, but is never drawn at a guessed place.
- A slide that cannot open shows the stage's notice, never a stand-in picture.

## Consequences

Pan, zoom, tools, overlays and the minimap act on the real slide in every screen that moves over. Prototype only parts of the old full viewer, such as the cell grid, type bar and object table, are not on the engine viewer until a task brings them over, and the prototype gallery still shows them. Compare, focus mode and the prototype only parts of guided review (decision notes, cell grid, coach marks) move over in later tasks, and `apps/web/test/no-prototype-in-production.test.ts` lists what is left. Going back to two viewers would mean keeping two sets of tools in step again.

## Amendment 2026-12-25, which parts of the old review screens came over

PILOT-127 (every review choice and promised block works in the live viewer) went through the parts that only the old review screens drew.

- Brought over: the Order and Answer buttons choices, Model warnings, the track record, Calibration details, the object table with its CSV, the side panel in a second window, and the learner that offers to retype similar cells after ten corrections. The learner only offers. A reviewer presses Retype for each cell, because a decision stays with the reviewer.
- Not brought over: the chip that says when the number of tumor cells is settled. The old chip added a fixed 154 cells to the sample (`clusterSureCells` in `cell-count-chip.tsx`), and no API returns how many tumor cells a cluster holds. A real chip needs that count from the server and belongs to node staging, since the 200 cell line is a staging line ([ADR 0298](0298-sentinel-node-deposit-categories-and-pn-wording-from-published-staging-guidance.md), sentinel node categories from published guidance).
- Node staging, its area calls and the ruler that measures an area were not dropped on purpose. [ADR 0450](0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders and everything clinical is removed) lists "Analysis templates and node staging in the review panel" under what is kept, and no later ADR changes that. They are missing from the live viewer only because no task moved them.

## Amendment 2026-12-25, which maps came over

PILOT-130 (the live viewer draws the density, confidence and agreement maps and the swipe line) checked which of the old views have saved data behind them.

- Built: the confidence map from the saved score of each cell, the cell density map, the agreement of the AI and the reviewed regions, the agreement between two reviewers, and the swipe line between two result sets. They are one choice at a time in the Display tab, each with its legend. The zoomed-out picture of a cell set mixes how many cells there are with their score and has no scale, so it did not replace the density map.
- The agreement between reviewers shows only what the API returns, which is nothing until both have submitted and the reader may see the other one.
- A task that locks confidence at hidden now keeps the scores out of the cell summary, the cell chunks and the regions for its reviewers until they submit. Before, only the screen hid them. The same lock closes the confidence map, and a heatmap locked at off closes both cell maps.
- Dropped: the coloured view of two models. It ran on overlap of regions only, and the swipe line shows the same two sets for cells and regions. Dropped too: the threshold bar in the map legends, which never moved, and the dot for each cell in the small area map, which the old screen drew from invented places and which the live map never receives.
- The swipe line clips only on the Viv route, so the viewer uses the Viv route while a swipe is on and goes back to the chosen route after it.
- In a review task the swipe line also compares the set under review with the other sets that are switched on. It only clips outlines the task already draws and never names the set, so it reveals nothing a blinded task hides.
