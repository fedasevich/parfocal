# The old review screens

Date: 2026-12-25. Task: TEST-066 (the old review screens go, and their useful tests move to the live viewer). State: the old screens are removed, the tests are not finished, see "What is left".

## How it was counted

The first guided review, the cells page and the first full viewer wrote a line to the browser console, and every spec that could open one of them ran once on the built app. A test counts when that line appeared in it. 624 tests ran in 23 minutes, and 238 tests in 69 files drew an old screen. The earlier count of 193 in 63 files read only the addresses in the specs, so it missed tests that go through the prototype index.

One test of the 624 failed, "the real slide stage docks its tools and moves the magnification bar to the top right" in `tools-layout.spec.ts`. It opened no old screen. Its cause is not known.

## Findings: what the old screens have and the live viewer lacks

Each was found by reading the code: the parts below are reached only from the old screens. The commit to read them in is `54b7f0c1`.

Built with this task:

- The mark on a cell that may not be a nucleus had no action in the live cells strip. It now disagrees with "Not a cell" and can be undone. Promised by AINUC-008 (the "May not be a nucleus" flag).
- The switch "Move on by itself" did nothing in live guided review. An answer now stays on the object when it is off. Promised by VIZ-011 (display choices drive guided review).

Not built:

- High: three switches in Settings, AI, do nothing: Model warnings, Track record block and Calibration details. The blocks were drawn only by the first full viewer (`viewer-model-warnings.ts`, `ai-record-lines.ts`, `ai-record-blocks.tsx` in `screens/viewer`). So a typer under the accuracy floor gives no warning in the viewer people use. To see it, open RT-15 in the live viewer and look for "Model warnings". Promised by REVIEW-024 (model warnings on the full viewer) and REVIEW-013 (track record by confidence band).
- High: the display choices Order and Answer buttons, offered in the Display tab and in the new task wizard, are not read by the live viewer. To see it, pick "Under the slide" in the Display tab of a guided review.
- Medium: the learner that retypes similar cells after ten corrections is not in the live viewer. Promised by AILEARN-003 (learner UI) and AILEARN-008 (the review viewer gives the learner real embeddings).
- Medium: the count chip that says when the number of tumor cells is settled is not in the live viewer.
- Medium: the object table with its CSV is not in the live viewer. Promised by VIZ-006 (object table and stats).
- Medium: the side panel in a second window drew the first full viewer, and nothing in the live viewer opens it. Promised by SHELL-011 (second-monitor pop-out windows).
- To decide: the area calls, the staging card and the ruler that measures an area for it. They may have been dropped with ADR 0450 (cases become plain folders and everything clinical is removed), which was not checked.

ADR 0398 (every viewer screen draws the slide through one engine stage) already says that the object table and other parts are not in the live viewer until a task brings them over.

Update of 2026-12-25 by PILOT-127 (every review choice and promised block works in the live viewer): the settings blocks, the display choices, the object table and the learner are built. The new task wizard also never sent its display defaults and locks to the API, so no choice made there reached a reviewer, and now it does. The reasons for the count chip and for staging are in the amendment of [ADR 0398](../adr/0398-every-viewer-screen-draws-the-slide-through-one-engine-stage.md) (every viewer screen draws the slide through one engine stage). The side panel opens in a second window that runs the live viewer with only its panel showing.

Update of 2026-12-25, half B of the tests. The live viewer was broken on purpose for the groups whose old tests were deleted: the way objects draw, the area keys, the refused submit and the object table. The five named tests turned red. Moving the rest found these gaps.

Fixed:

- High: unlocking a slide opened it at the whole slide and not where it was locked. The old viewer kept the place in the address.
- Medium: on a tablet the tool buttons were cut at both sides of the rail and the top bar was 44 px and not 56 px, because the styles named the old viewer. Promised by DEV-008 (tablet layout).
- Low: a compare address with a slide of another folder left the right pane empty.
- Low: "Whole slide" in the progress window left that window open over the slide.
- Low: the debug handle could not read or move the camera.

Not built:

- Medium: the place on the slide is not kept while you move. The address and the saved resume state hold only the place the page was opened at, so a reload and "Continue" on Home go back to it. Promised by HOME-003 (resume state).
- Built since by PILOT-130 (the live viewer draws the maps and the swipe line): the density map, the confidence map, the coloured agreement views and the swipe line. Promised by VIZ-003 (heatmap, density and confidence maps), VIZ-004 (diff and agreement), VIZ-005 (swipe and side by side) and VIZ-009 (confidence map in the View group).
- Medium: hiding one class with a switch or its key, with its count. Promised by VIZ-002 (how objects draw).
- Low: a switch that hides your own review. Promised by VIZ-001 (result sets in the Display panel).
- Low: the minimap does not fade near the pointer. Promised by NAV-006 (smart minimap state machine).
- Low: the edge cues that name the previous and next area with the distance.
- Low: an address with both an object and a place opens at the object.

Update of 2026-12-25 by PILOT-129 (the live viewer keeps your place and lets you hide one class): the place, the class switches, the switch for your own review, the fade of the map, the edge cues and an address with an object and a place are built. In gzip bytes, before and after this work on the same base: first page 373,907 and 373,689, viewer engine 320,818 and 320,820, all code 3,928,472 and 3,932,620. Removing the unused exports saved nothing in the build, because the bundler already left them out.

## What is left

The old screens are gone since commit `4a072d5c`: 48 files deleted, about 10,000 lines less. Before and after, in gzip bytes: first page 374,464 and 373,413, viewer engine 320,858 and 320,818, all code 4,006,465 and 3,921,739. `old-review-addresses.spec.ts` opens every old address.

The specs below then ran once on the built app without any change to them. The run was stopped after the files up to `guided-drawn-review.spec.ts`, because each old selector waits for its full timeout. The table says which rows passed, which failed and which have no result yet. A failure is an old selector or a real gap, and nobody has looked yet. A pass alone does not prove a row, because the live viewer was not broken to see it turn red.

1. Set the fate of each row that starts with `open`, and break the live viewer once per group.
2. The last answer button is partly below the fold in guided review at 1280 by 720 with "About this task" open.
3. Done: the exports that only the old screens used are removed with their unit tests. `layerSideOf` and `swapSlides` stay for PILOT-130 (the live viewer draws the maps and the swipe line). Reading them found one lost behaviour: the Submit dialog no longer listed what is still not sure. It does again, with a button that goes there. `MinimapAreas` drew numbered areas on the map from fixed mock shapes, and the live map does not draw them.
4. Done: the issue rows with no live state are listed below.

## Found in half A

Half A is the guided review and the cells. Built, each with a test that fails without it:

- High: a submitted review could not be reopened. The answers looked open and the server refused each one. The live viewer now locks a submitted slide and offers "Reopen my review", which [ADR 0069](../adr/0069-slide-pipeline.md) (the slide pipeline) promises until sign-off.
- Medium: the live viewer said nothing when the connection was lost. It now shows the shared banner.
- Medium: "Move on by itself" switched off was ignored for cells with the type bar.
- Low: at 1280 by 720 the last answer button was below the fold, and after "Got it, start" the panel stayed scrolled.

Not built:

- Medium: the gallery of one zone with "Rest look right", and zones over a whole paged result set. The live viewer lists zones only of a task that samples random cells, and a click opens the first open cell. The old one ran only on invented cells. "Rest look right" is built since, see part 2 below.

Only a row that says "red when" had the live viewer broken to see the named test fail. In the other proven rows the test was matched by its title and its steps, and nobody has broken the viewer yet.

## Found in part 2 of half A

These rows belong to the object table, the object IDs, the review popovers, the review rail, the settings blocks and the read-only project. Built, each with a test that is red without it:

- High: the live viewer forgot where a person was on a slide. Q, E and a reload always opened the whole slide. The owner chose on 2026-11-04 that a slide comes back where it was left ([ADR 0229](../adr/0229-slide-camera-remembered-per-device.md), a slide's camera is remembered on the device), and only the old viewer did it. Guided review, the cells view, compare, an address with an object or a view, and study sessions still open as before.
- Medium: "Rest look right" was gone. An open zone in Review now has the button and Shift+K. It agrees with every open cell of the zone in one batch and can be undone. It is not shown in a blind task or when answers are off.
- Medium: the tags of regions close together covered each other. Each tag now takes the first free side of its region, the current object first, and a tag with no free side is hidden.
- Low: at 1280 by 720 the chip of the sampled cells covered the hint on how to move in guided review.

Not built:

- Medium: zones over a whole paged result set. The live viewer makes zones in the browser from the cells of a task that samples random cells. A paged result has up to a million cells, so the zones must be computed on the server and need a new API.
- Low: "Side by side" on a row of the slides popover. Compare and its picker need one more click.

23 breaks were tried here, and 19 turned a test red at once. Three stayed green because the tests were too weak: the ID labels switch was checked on a slide without tags, the overlap test did not move the region, and nothing pressed Next slide in the progress popover. All three are fixed and then turned red. One stayed green because the behaviour did not change: a link to an object flies to the object even if the remembered view comes first.

## Issue rows without a state in the live viewer

Five rows were taken out of the issue states index with the old screens, because no address of the live viewer shows them:

| Row | Does the live viewer have the state | Proven by |
| --- | --- | --- |
| Tiles loading | Yes, no address starts it | `tile-loading.spec.ts` |
| Not loaded yet | Yes, no address starts it | `tile-loading.spec.ts`: the checker marks only the slide area |
| Slow source | Yes, no address starts it | `tile-loading.spec.ts` |
| Remote source offline | Yes, on a remote slide, and RT-14 has none | `remote-slide.spec.ts` |
| A required question | Yes, in the Submit dialog once every object has an answer | `slide-opinion-form.spec.ts` |

Two rows are still in the index and open the live viewer without the state they name:

- "Display, a setting locked by the task" opens the Display tab of RT-14, whose fake data locks nothing. The live viewer shows a lock when a task has one.
- "Skipped objects" opens guided review at the first open object. The live viewer has no list of skipped objects. It has the dots, the open count and the way to the first open object.

## Every test that opens an old screen

One row is one test. `guided`, `cells` and `viewer` name the old screen it draws. The fate of a test is `open` until someone proves it, moves it or drops it.

| Test | Old screen | Fate |
| --- | --- | --- |
| `add-missed.spec.ts`: a task with add what the AI missed turned off shows no add button | guided | moved, opens the live viewer only |
| `add-missed.spec.ts`: on a cell the guided still saves the missed object as a cell | guided | moved into `add-missed.spec.ts`: add a cell the AI missed turns off by Escape, and a click saves a cell |
| `add-missed.spec.ts`: the guided still draws the missed region and lists it after a reload | guided | proven by `add-missed.spec.ts`: a task with add what the AI missed draws the missed region and keeps it after a reload |
| `app-tables.spec.ts`: an object table row takes focus by Tab and opens with Enter | viewer | moved into `live-object-table.spec.ts`: the object table opens under the slide, red when Enter on a row does nothing |
| `blinded-slide-threads.spec.ts`: a blinded reviewer sees no other reviewer's slide pin or thread before submitting | viewer | kept, opens the live address |
| `cell-count-settled.spec.ts`: opening a slide whose count is open shows no toast | guided | gone, the count chip was dropped by the amendment of ADR 0398 (one engine stage), because its number was never real |
| `cell-count-settled.spec.ts`: the tumor cell count settles after two disagrees and the toast says to stop | guided | gone, the count chip was dropped by the amendment of ADR 0398 (one engine stage), because its number was never real |
| `cell-decision-ai-call.spec.ts`: a cell decision sends the class and score the screen showed and the API keeps them | guided | kept, opens the live address |
| `cell-focus.spec.ts`: a click on a neighbouring cell on the slide selects it | viewer | proven by `study-click-cells.spec.ts`, red when clicks on the slide pick nothing |
| `cell-focus.spec.ts`: a comment pin drops on a cell with the comment tool on | viewer | proven by `result-object-comments.spec.ts`: the comment tool on a cell anchors to the cell, not broken to check |
| `cell-focus.spec.ts`: a signed off slide shows the type bar disabled with the reason | viewer | proven by `viewer-issue-states.spec.ts`: a signed off task locks the answers. The live viewer hides the type bar instead of disabling it. Not broken to check |
| `cell-focus.spec.ts`: cells are answered with the keyboard only on the slide | viewer | proven by `stage-cells-grid.spec.ts` (the arrow keys step one cell each), red when a step does nothing, and `cell-unselect.spec.ts` (Esc) |
| `cell-focus.spec.ts`: cells are answered with the mouse only on the slide | viewer | proven by `study-change-type.spec.ts` (choosing Immune in the type bar) and `zone-gallery.spec.ts` |
| `cell-review-minimap.spec.ts`: Always keeps the cell review minimap when zoomed out | cells | proven by the live twin in the same file |
| `cell-review-minimap.spec.ts`: Never shows no minimap in cell review and Z still opens the whole slide | cells | proven by the live twin in the same file |
| `cell-review-minimap.spec.ts`: the arrow keys on the grip move the cell review minimap between corners | cells | moved into `cell-review-minimap.spec.ts`: the live minimap moves by drag and by arrow keys |
| `cell-review-minimap.spec.ts`: the cell review minimap drags to another corner and is there after a reload | cells | proven by the live twin in the same file |
| `cell-review-minimap.spec.ts`: When useful hides the cell review minimap zoomed out and shows it after zooming in | cells | proven by the live twin in the same file |
| `chrome-share.spec.ts`: Review chrome share at 1280x900 | viewer | moved to `live-viewer-frame.spec.ts` (the frame of a review takes at most its share) |
| `chrome-share.spec.ts`: Review chrome share at 1440x900 | viewer | moved to `live-viewer-frame.spec.ts` (the frame of a review takes at most its share) |
| `chrome-share.spec.ts`: Review chrome share at 1920x900 | viewer | moved to `live-viewer-frame.spec.ts` (the frame of a review takes at most its share) |
| `compare-alignment.spec.ts`: line up automatically proposes an offset and clearing keeps the panes linked | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-cursor.spec.ts`: the shared cursor sits on the same point of the live stage and the right pane | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-layouts.spec.ts`: each layout places its panes where the layout says | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-layouts.spec.ts`: four panes move together while linked and each pane picks its own slide | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-pane-picker.spec.ts`: A2 goes next to A1 from a pane chip and swaps when picked on the other side | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-pane-picker.spec.ts`: A2 goes next to A1 from the inspector Change button and Swap sides swaps them | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-rotation.spec.ts`: a typed angle turns the left pane alone, or every pane when turned together | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-rotation.spec.ts`: rotating the right pane alone keeps the link and only turns that pane | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-saved-alignment.spec.ts`: an aligned compare pair is kept, restored after reopening and cleared by Clear | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-viewer-faults.spec.ts`: a pointer move over a compared slide draws the crosshair and not the whole viewer | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-viewer-faults.spec.ts`: a wheel zoom in compare moves the other pane and does not draw the whole viewer | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-viewer-faults.spec.ts`: an automatic line up that ends after another slide was picked is dropped | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-wheel.spec.ts`: a wheel notch and a pinch zoom a compare pane as much as the single viewer | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `compare-wheel.spec.ts`: one wheel notch zooms a compare pane by one engine step | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `debug-handle.spec.ts`: the debug handle reads and moves the full viewer camera | viewer | moved, and the live viewer got the camera calls it lacked |
| `decision-notes.spec.ts`: a note with a quick reason and a mention saves on Enter, and Esc cancels | guided | moved, joined into `decision-notes.spec.ts`: a note with a quick reason and a mention reaches the Comments tab and the adjudicator |
| `decision-notes.spec.ts`: a note written in guided review shows in the Comments tab and the adjudicator view | guided, viewer | moved, joined into `decision-notes.spec.ts`: a note with a quick reason and a mention reaches the Comments tab and the adjudicator |
| `decision-notes.spec.ts`: the open note field has no accessibility violations | guided | moved, joined into `decision-notes.spec.ts`: a note with a quick reason and a mention reaches the Comments tab and the adjudicator |
| `deep-links.spec.ts`: guided review, the evaluation report, setup, settings and admin open from a link | guided | kept, opens the live address |
| `display-panel.spec.ts`: a locked control is read-only text with the task's reason | guided | moved, the part with a scripted lock is deleted because `settings-default-preset.spec.ts` (Hidden keeps scores out) reads a real one |
| `display-panel.spec.ts`: changing a setting updates the summary, marks the preset and keeps Save blocked on the task default | guided | kept, opens the live address |
| `display-panel.spec.ts`: each group folds to a one-line summary | guided | kept, opens the live address |
| `display-panel.spec.ts`: in the full viewer a preset switches with the keys and is recorded with the next decision | viewer | kept, opens the live address |
| `display-panel.spec.ts`: Save as refuses a name that is already taken and then saves a new one | guided | kept, opens the live address |
| `display-panel.spec.ts`: Save is disabled with the reason Nothing changed | guided | kept, opens the live address |
| `display-panel.spec.ts`: Shift+3 switches to the second preset with an Undo and Shift+1 goes back | guided | kept, opens the live address |
| `display-panel.spec.ts`: the panel passes axe | guided | kept, opens the live address |
| `display-panel.spec.ts`: the preset in force is recorded with the next decision in guided review | guided | kept, opens the live address |
| `dock-magnification-bar.spec.ts`: the docked compare screen keeps the Linked pill above the dock | viewer | moved, the same test opens the live address |
| `drawn-review-wording.spec.ts`: a custom opinion form reads as AI on the reviewer's screen | guided | moved into `drawn-review-wording.spec.ts`: the opinion form asks about the drawn outlines or about the AI |
| `drawn-review-wording.spec.ts`: a custom opinion form reads as drawn on the reviewer's screen | guided | moved into `drawn-review-wording.spec.ts`: the opinion form asks about the drawn outlines or about the AI |
| `drawn-review-wording.spec.ts`: the display tab of a drawn review orders by drawing, not by the AI | guided | moved into the live Display tab test of the same file |
| `drawn-review-wording.spec.ts`: the guided card of a drawn outline names it as drawn | guided | moved into the live coach and card test of the same file |
| `first-read.spec.ts`: the scene search parameter never skips the first read gate on a hide-the-AI task | guided | kept, it checks an old address on purpose |
| `flow-map.spec.ts`: every box opens a route of the app, never the not found page, part 1 | guided | kept, it checks the links of the flow map |
| `flow-map.spec.ts`: every box opens a route of the app, never the not found page, part 2 | guided, viewer | kept, it checks the links of the flow map |
| `flow-map.spec.ts`: every box opens a route of the app, never the not found page, part 3 | cells | kept, it checks the links of the flow map |
| `flow-map.spec.ts`: every box opens a route of the app, never the not found page, part 4 | guided | kept, it checks the links of the flow map |
| `full-viewer.spec.ts`: a row click opens the object, an answer lands in the list and Whole slide goes back | viewer | proven by `decisions-both-modes.spec.ts` (K, X and U decide the selected object), old test deleted |
| `full-viewer.spec.ts`: a submit the server refuses shows as failed, stays on the slide and Try again sends it | guided, viewer | proven by `agree-rest-and-submit.spec.ts` (a refused submit stays on the slide), old test deleted |
| `full-viewer.spec.ts`: a task that hides confidence locks the Confidence map in the View group | viewer | moved to `live-maps.spec.ts` (the maps and the swipe line) |
| `full-viewer.spec.ts`: every full viewer and Visualize scene opens from the prototype index, part 1 | viewer | proven by `old-review-addresses.spec.ts` (every old address opens the live viewer), old test deleted |
| `full-viewer.spec.ts`: every full viewer and Visualize scene opens from the prototype index, part 2 | viewer | proven by `old-review-addresses.spec.ts` (every old address opens the live viewer), old test deleted |
| `full-viewer.spec.ts`: every full viewer and Visualize scene opens from the prototype index, part 3 | viewer | proven by `old-review-addresses.spec.ts` (every old address opens the live viewer), old test deleted |
| `full-viewer.spec.ts`: every full viewer and Visualize scene opens from the prototype index, part 4 | viewer | proven by `old-review-addresses.spec.ts` (every old address opens the live viewer), old test deleted |
| `full-viewer.spec.ts`: G then n flies to each area, the brackets step through them and each is visited at 10x | viewer | proven by `area-nav-live.spec.ts` (the brackets, G then 2, and visits past 10x), old test deleted |
| `full-viewer.spec.ts`: Guided and Full viewer switch between the two ways to review | guided, viewer | proven by `review-panel-buttons.spec.ts` (Review leaves guided review), old test deleted |
| `full-viewer.spec.ts`: Save as opens Save a preset, which saves under a new name | viewer | proven by `display-panel.spec.ts` (Save as refuses a taken name and saves a new one), old test deleted |
| `full-viewer.spec.ts`: Submit opens the opinion dialog and Try again clears the error | viewer | proven by `agree-rest-and-submit.spec.ts` (a refused submit stays on the slide), old test deleted |
| `full-viewer.spec.ts`: the Confidence map turns on and off from the View group with the engine colours | viewer | moved to `live-maps.spec.ts` (the maps and the swipe line) |
| `full-viewer.spec.ts`: the filter chips narrow the list and Show the cells opens the cells panel | viewer | moved to `live-viewer-navigation.spec.ts` (the filter chips narrow the object list) |
| `full-viewer.spec.ts`: the staging cards show only in a project with the sentinel node template | viewer | deleted, node staging is left out until a study needs it (docs/decisions.md) |
| `full-viewer.spec.ts`: View in the Display tab switches between the ways to show results | viewer | proven by `live-object-table.spec.ts` (the object table opens under the slide), old test deleted. The other views are missing, see the findings |
| `guided-coach.spec.ts`: a scene or a deep link to an object does not open the tips | guided | proven by `guided-coach.spec.ts`: a deep link to an object on the stage does not open the tips |
| `guided-coach.spec.ts`: the first scene keeps showing the tips and Got it, start opens the region scene | guided | gone, it only checked a scripted scene of the old screen. The tips and Got it, start are proven by the first test of the file |
| `guided-disagree.spec.ts`: disagreeing on a region offers four reasons and keeps the chosen one | guided | proven by `guided-card-parts.spec.ts` (the reasons) and `review-edit-entry.spec.ts` (the chosen one stays), red when a reason is not saved |
| `guided-disagree.spec.ts`: redrawing the outline from guided review saves a new outline and leaves the AI one | guided | proven by `review-fix-live.spec.ts`: a reviewer redraws a region from the live card |
| `guided-display-drives.spec.ts`: move on by itself decides whether an answer goes to the next object | guided | proven by `live-review-promises.spec.ts` for regions and `guided-final-form.spec.ts` for cells |
| `guided-display-drives.spec.ts`: the answer buttons move under the slide and back into the card | guided | proven by `live-display-choices.spec.ts`, red when the place is ignored |
| `guided-display-drives.spec.ts`: the order setting changes which object guided review opens on | guided | proven by `live-display-choices.spec.ts`, red when the order is ignored |
| `guided-display-drives.spec.ts`: the zoom setting changes how close the camera starts | guided | proven by `guided-zoom-around.spec.ts`, red when the zoom is ignored |
| `guided-drawn-review.spec.ts`: a reviewer agrees with, disagrees with and fixes a drawn outline | guided | moved into `drawn-review-wording.spec.ts`: the live guided coach and card say a person drew the outline. The redraw is proven by `review-fix-live.spec.ts` |
| `guided-final-form.spec.ts`: the guided scene opens the ready card at once and returns to it with move on off | guided | moved, `guided-final-form.spec.ts`: with move on by itself off, the last answer stays and J opens the ready card |
| `guided-final-form.spec.ts`: the guided scene opens the ready card at once and returns to it with move on on | guided | proven by the live tests of the same file |
| `guided-node-staging.spec.ts`: a sentinel task takes all three area calls, hands the category over and lists unsure areas before submit | guided | gone, node staging was only on the old screen and waits for an owner answer in docs/decisions.md (tumor cell count and lymph node staging in review) |
| `guided-node-staging.spec.ts`: a task without the sentinel template keeps the generic decisions | guided | gone, the live viewer has no staging to leave out |
| `guided-review.spec.ts`: a failed submit says every decision is saved and Try again submits | guided | proven by `agree-rest-and-submit.spec.ts` |
| `guided-review.spec.ts`: a reviewer submits, reopens, submits again and the next slide opens | guided | moved, `guided-review.spec.ts`: a submitted slide stays locked until the reviewer reopens it. Reopening was missing in the live viewer, it is built |
| `guided-review.spec.ts`: a slide is reviewed with the mouse alone, and each answer moves on by itself | guided | moved, same file |
| `guided-review.spec.ts`: a slide with no open threads shows no submit warning | guided | moved, same name |
| `guided-review.spec.ts`: submitting with open threads warns and still goes through | guided | moved, `guided-review.spec.ts`: a slide is answered with the mouse alone |
| `guided-review.spec.ts`: the blind guided review scene opens on fake data | guided | proven by `type-badge.spec.ts`: a blind task shows no type badge |
| `guided-review.spec.ts`: the cellrest guided review scene opens on fake data | guided | proven by `slide-done-opinion.spec.ts` |
| `guided-review.spec.ts`: the cells gallery opens every scene on fake data | cells | proven by `stage-cells-grid.spec.ts` and `type-badge.spec.ts` (blind) |
| `guided-review.spec.ts`: the cells gallery shows the X action on cells that may not be nuclei and the X marks one disagree | cells | proven by `live-review-promises.spec.ts`: the mark on a cell that may not be a nucleus |
| `guided-review.spec.ts`: the cellwhole guided review scene opens on fake data | guided | proven by `slide-region-tags.spec.ts` |
| `guided-review.spec.ts`: the certainty guided review scene opens on fake data | guided | proven by `review-edit-entry.spec.ts` |
| `guided-review.spec.ts`: the comments guided review scene opens on fake data | guided | proven by `result-object-comments.spec.ts` |
| `guided-review.spec.ts`: the connlost guided review scene opens on fake data | guided | moved into `issue-pages.spec.ts` |
| `guided-review.spec.ts`: the decision toast is gone after 4 seconds and the decision stays | guided | moved, `guided-review.spec.ts`: the notice of an answer goes after 4 seconds and the answer stays, red when it stays 20 seconds |
| `guided-review.spec.ts`: the disagree guided review scene opens on fake data | guided | proven by `guided-card-parts.spec.ts` |
| `guided-review.spec.ts`: the display guided review scene opens on fake data | guided | proven by `live-display-choices.spec.ts` |
| `guided-review.spec.ts`: the done guided review scene opens on fake data | guided | proven by `guided-final-form.spec.ts` |
| `guided-review.spec.ts`: the dots carry a check, a cross and a question mark, and an open one carries none | guided | moved, `guided-review.spec.ts`: a slide is answered with the mouse alone |
| `guided-review.spec.ts`: the first guided review scene opens on fake data | guided | proven by `guided-coach.spec.ts` |
| `guided-review.spec.ts`: the grid guided review scene opens on fake data | guided | proven by `stage-cells-grid.spec.ts` |
| `guided-review.spec.ts`: the locked guided review scene opens on fake data | guided | moved into `live-display-choices.spec.ts`: a display setting the task locks is read-only text, red when the lock is ignored |
| `guided-review.spec.ts`: the mention guided review scene opens on fake data | guided | proven by `decision-notes.spec.ts` |
| `guided-review.spec.ts`: the mention scene offers only people who may see the comment | guided | moved into `decision-notes.spec.ts` |
| `guided-review.spec.ts`: the next slide card opens on fake data | guided | moved into `guided-review.spec.ts`: a slide is answered with the mouse alone |
| `guided-review.spec.ts`: the noresults guided review scene opens on fake data | guided | proven by `viewer-issue-states.spec.ts` |
| `guided-review.spec.ts`: the note guided review scene opens on fake data | guided | proven by `decision-notes.spec.ts` |
| `guided-review.spec.ts`: the preset guided review scene opens on fake data | guided | proven by `settings-default-preset.spec.ts` |
| `guided-review.spec.ts`: the region guided review scene opens on fake data | guided | proven by `guided-review-panel.spec.ts` |
| `guided-review.spec.ts`: the reopen box shows the submitted banner | guided | moved, `guided-review.spec.ts`: a submitted slide stays locked until the reviewer reopens it |
| `guided-review.spec.ts`: the required guided review scene opens on fake data | guided | proven by `slide-opinion-form.spec.ts` |
| `guided-review.spec.ts`: the signedoff guided review scene opens on fake data | guided | proven by `viewer-issue-states.spec.ts` |
| `guided-review.spec.ts`: the skipped guided review scene opens on fake data | guided | gone, it only checked a scripted scene of the old screen |
| `guided-review.spec.ts`: the slidefail guided review scene opens on fake data | guided | proven by `viewer-issue-states.spec.ts` |
| `guided-review.spec.ts`: the submitfail guided review scene opens on fake data | guided | proven by `agree-rest-and-submit.spec.ts` |
| `guided-review.spec.ts`: the top bar says Cells mode while cells are being reviewed | guided | gone, the note belonged to the old top bar. The live top bar shows the mode switch |
| `guided-review.spec.ts`: the withdrawn guided review scene opens on fake data | guided | proven by `viewer-issue-states.spec.ts` |
| `guided-review.spec.ts`: the yesno guided review scene opens on fake data | guided | proven by the unit test `decision-styles.test.ts`. No browser test asks a yes or no question |
| `guided-review.spec.ts`: Undo on the last object of a slide opens the slide again at that object | guided | moved, `guided-review.spec.ts`: a slide is answered with the mouse alone |
| `guided-review.spec.ts`: Undo takes a decision back inside 4 seconds and leaves the slide centre free | guided | proven by `decision-undo.spec.ts` and `undo-notice-place.spec.ts` |
| `guided-start-object.spec.ts`: guided review opens on an undecided cell when the display settings arrive late | guided | kept, opens the live address |
| `guided-start-object.spec.ts`: guided review opens on an undecided cell when the saved decisions arrive late | guided | kept, opens the live address |
| `how-objects-draw.spec.ts`: a class can be hidden with its switch or its key and shows its count | viewer | moved to `live-class-switches.spec.ts`: a class of a result is hidden with its switch or its keys without fetching again |
| `how-objects-draw.spec.ts`: confidence shows as a number, a word, a colour or nothing | viewer | moved to `live-viewer-display.spec.ts` (the Confidence choice) |
| `how-objects-draw.spec.ts`: draw as, width and colour change how the regions draw | viewer | moved to `live-viewer-display.spec.ts` (width, colour and cutoff), drawing as fill or dots is proven by `object-opacity.spec.ts` |
| `how-objects-draw.spec.ts`: opacity fades the objects | viewer | proven by `object-opacity.spec.ts` (at 10% opacity), old test deleted |
| `how-objects-draw.spec.ts`: the score cutoff draws low objects dashed and faint without changing what is in scope | viewer | moved to `live-viewer-display.spec.ts` (width, colour and cutoff) |
| `inspector-panel.spec.ts`: dragging below 220 hides the panel, a floating tab names the section and brings it back | viewer | moved, the same test opens the live viewer |
| `inspector-panel.spec.ts`: hide while panning fades the panel only during a drag on the slide | viewer | proven by `engine-viewer.spec.ts`: hide while panning takes the whole side panel away during a drag, not broken to check |
| `inspector-panel.spec.ts`: I hides and restores the panel and the rail has no panel button | viewer | moved, the same test opens the live viewer |
| `inspector-panel.spec.ts`: the arrow keys resize the focused handle | viewer | moved, the same test opens the live viewer |
| `inspector-panel.spec.ts`: the panel opens at 340 and a drag resizes it between 280 and 560 | viewer | moved, the same test opens the live viewer |
| `inspector-panel.spec.ts`: the width and the hidden state survive a reload | viewer | moved, the same test opens the live viewer |
| `issue-pages.spec.ts`: guided review shows the shared banner for a real lost connection and for the scene | guided | moved, `issue-pages.spec.ts`: a lost connection shows the shared banner in guided review and in Review. The live viewer had no banner, it is built |
| `issue-pages.spec.ts`: the full viewer shows the shared banner for the scene and a real lost connection | viewer | moved, `issue-pages.spec.ts`: a lost connection shows the shared banner in guided review and in Review. The live viewer had no banner, it is built |
| `keyboard-flows.spec.ts`: review: a reviewer picks an object and decides it with the keyboard only | viewer | kept, opens the live address |
| `layout-settings.spec.ts`: hiding the panel in Settings leaves the floating tab on the slide | viewer | moved to `live-viewer-frame.spec.ts` (the side panel takes the width and hides) |
| `layout-settings.spec.ts`: the Panel while moving setting hides the panel during a drag, with no checkbox on the slide | viewer | proven by `panel-while-moving.spec.ts` (Hides while panning and Stays put), old test deleted |
| `layout-settings.spec.ts`: the side panel width chosen in Settings sets the width on the slide | viewer | moved to `live-viewer-frame.spec.ts` (the side panel takes the width) |
| `layout-shift.spec.ts`: the case inspector does not shift while findings stream in | viewer | deleted, the stream of findings was a script (`stream=1`). Nothing measures shifts in the live panel |
| `layout-shift.spec.ts`: the map fills in and staging areas appear as the job streams while the view stays put | viewer | deleted, staging areas and the stream were a script. Objects that stream in are proven by `run-stream.spec.ts` |
| `layout-shift.spec.ts`: the skeleton pulses on the motion tokens and stands still under reduced motion | viewer | moved to `skeleton-pulse.spec.ts` |
| `learner-embeddings.spec.ts`: a paged slide gives the learner real embeddings after ten retypes | viewer | proven by `live-learner.spec.ts` on the slide's own cells, not broken to check. Embeddings of a paged set are listed as missing |
| `learner-zone.spec.ts`: the changed zone appears after ten corrections and is reviewed like any zone | viewer | gone, the live viewer retypes nothing by itself, so it has nothing to undo or forget. `live-learner.spec.ts` covers its offer to retype |
| `learner-zone.spec.ts`: undo all gives the typer's calls back and forget clears what was learned | viewer | gone, the live viewer retypes nothing by itself, so it has nothing to undo or forget. `live-learner.spec.ts` covers its offer to retype |
| `measure-area.spec.ts`: measuring the lead area pre-draws the ruler, replaces the AI size and settles the hero | viewer | deleted, the area ruler was dropped with node staging (docs/decisions.md) |
| `minimap-held-corner.spec.ts`: the minimap keeps its corner while the view pans, Smart minimap · Checking cells at 40x | viewer | moved, one test on the live viewer (the minimap keeps its corner while a review pans) |
| `minimap-held-corner.spec.ts`: the minimap keeps its corner while the view pans, Smart minimap · Reading at 10x | viewer | moved, one test on the live viewer (the minimap keeps its corner while a review pans) |
| `no-tumor-scan.spec.ts`: a slide with no tumor flagged scans the tissue one field at a time | viewer | gone with node staging. The scan itself is proven by `tissue-scan.spec.ts`, not broken to check |
| `object-ids.spec.ts`: picking a table row selects the object and a selected object highlights its row | viewer | moved into `live-object-table.spec.ts`: the object table opens under the slide, red when a picked row does not select |
| `object-ids.spec.ts`: the ID labels switch in the Display tab turns the tags on the slide off and on | viewer | moved, `object-ids.spec.ts`: the ID labels switch takes the tags off the slide, red when the switch does nothing |
| `object-ids.spec.ts`: the ID tag in the object table copies the full ID of the object | viewer | moved into `live-object-table.spec.ts`: the object table opens under the slide |
| `object-ids.spec.ts`: the table downloads a CSV with one line per row | viewer | moved into `live-object-table.spec.ts`: the object table opens under the slide |
| `object-ids.spec.ts`: the tags on the slide never overlap each other | viewer | moved, `object-ids.spec.ts`: the tags of two regions in one place do not cover each other, red without the placement. It was missing in the live viewer, it is built |
| `object-thread-posts.spec.ts`: a comment written on an object in guided review survives a reload and shows in the Comments tab | guided, viewer | kept, opens the live address |
| `object-thread-posts.spec.ts`: a second comment on the same object replies in the same thread | guided | kept, opens the live address |
| `paged-review.spec.ts`: a reviewer fades, zones and decides cells on a paged result of 250,000 nuclei | viewer | gone, it ran only on invented cells (`pagedCells` in the address). Missing in the live viewer, see "Found in half A" |
| `paged-review.spec.ts`: the zone list covers the slide and a far field keeps its zone and the first decision | viewer | gone, it ran only on invented cells (`pagedCells` in the address). Missing in the live viewer, see "Found in half A" |
| `popout-sync.spec.ts`: an object selected in the side panel window is selected in the main window | viewer | moved, the same test opens the live address |
| `popout-sync.spec.ts`: the second window follows the main camera and moves it back | viewer | moved, the same test opens the live address |
| `presence.spec.ts`: the project page shows who is viewing which slide and clears when they leave | viewer | kept, opens the live address |
| `presence.spec.ts`: two people on one slide see each other within 2 s and it clears when one leaves | viewer | kept, opens the live address |
| `project-read-only.spec.ts`: home and the slide menu offer Run a model 0 times to SM | viewer | moved, `project-read-only.spec.ts`: home and an open slide offer Run a model 0 times to SM, red when everyone gets the start. The live viewer has no More menu, the start is in the Objects tab |
| `project-read-only.spec.ts`: home and the slide menu offer Run a model 1 times to DH | viewer | moved, the same test for DH opens the live viewer |
| `result-object-comments.spec.ts`: the compare view keeps the comments of the live pane on that pane | viewer | moved, the same test opens compare by its address and checks two panes, red without the comment layer |
| `result-sets-display.spec.ts`: a result set shows dashed behind the task set and hides again | viewer | moved to `live-viewer-display.spec.ts` (a result set that is switched on) |
| `result-sets-display.spec.ts`: hiding Your review removes the added regions from the slide | viewer | moved to `live-class-switches.spec.ts`: Your review hides the areas you added and brings them back |
| `review-popovers.spec.ts`: a slide reopened after a reload starts at its remembered view | viewer | moved, `review-popovers.spec.ts`: a slide comes back at the view it was left in. It was missing in the live viewer, it is built |
| `review-popovers.spec.ts`: Q and E step through the slides of the folder | viewer | proven by `live-slides-popover.spec.ts` and `viewer-steps-live.spec.ts`, both red when the keys do nothing |
| `review-popovers.spec.ts`: Side by side opens the chosen slide on the right and Compare slides opens its picker | viewer | gone, the live slides popover has one Compare button and no button per row. `viewer-frame-parts.spec.ts` proves that Compare slides opens the picker |
| `review-popovers.spec.ts`: switching slides keeps the camera each slide had | viewer | moved, `review-popovers.spec.ts`: a slide comes back at the view it was left in, red without the memory. It was missing in the live viewer, it is built |
| `review-popovers.spec.ts`: the full viewer ring shows Next slide and the slide chip lists the folder | viewer | proven by `live-slides-popover.spec.ts`: the slides popover on RT-14, red when a row click does nothing, and `viewer-steps-live.spec.ts` |
| `review-popovers.spec.ts`: the full viewer slide chip names a slide outside any folder | viewer | proven by `live-slides-popover.spec.ts`: the slides popover for a slide outside a folder, red without its title |
| `review-popovers.spec.ts`: the pinned slide strip is off until the setting turns it on | viewer | moved, the same test opens the live viewer, red when the strip is always on and when a click does nothing |
| `review-popovers.spec.ts`: the progress ring in the guided top bar opens the review progress popover | guided | proven by `live-top-bar.spec.ts`: the top bar of RT-14, and `viewer-steps-live.spec.ts`: the progress popover shows the task, red when Next slide does nothing |
| `review-popovers.spec.ts`: the slides popover shows block, status and the compare buttons, and picking a row switches slides | viewer | proven by `live-slides-popover.spec.ts`: the slides popover on RT-14, red when a row click does nothing |
| `review-rail.spec.ts`: a click on the slide in comment mode opens a thread pinned there | viewer | moved, `review-rail.spec.ts`: a comment on empty tissue in Review is pinned where the click was, red when the pin is 9 pixels off |
| `review-rail.spec.ts`: a posted pin thread shows up in the Comments tab | viewer | moved into the same test |
| `review-rail.spec.ts`: each review rail tool is pressed after its click | viewer | moved, `review-rail.spec.ts`: each review rail tool is picked by its button and by its key |
| `review-rail.spec.ts`: each review rail tool is pressed after its key | viewer | moved into the same test, red when the keys do nothing |
| `review-rail.spec.ts`: Esc leaves comment mode without a thread | viewer | moved into the same test |
| `review-rail.spec.ts`: smart select routes to Annotate with smart select picked | viewer | gone, the live viewer picks Smart select in Review and does not change the mode |
| `review-rail.spec.ts`: the comment tool opens the comments tab | viewer | gone, in the live viewer the comment is written on the slide and the open tab stays |
| `review-rail.spec.ts`: the S key routes to Annotate too | viewer | gone, the live viewer picks Smart select in Review and does not change the mode. `review-rail.spec.ts` presses the key |
| `session-lock.spec.ts`: a locked slide unlocks to the same camera position | viewer | moved, it found that unlocking lost the place, which is fixed |
| `session-lock.spec.ts`: a passkey unlocks a locked slide to the same camera position | viewer | moved, it found that unlocking lost the place, which is fixed |
| `session-lock.spec.ts`: an idle lock warns first, then leaves no slide or case text in the page | viewer | moved, it found that unlocking lost the place, which is fixed |
| `session-lock.spec.ts`: input during the warning keeps the page open | viewer | moved, it found that unlocking lost the place, which is fixed |
| `session-lock.spec.ts`: locking from the account menu unlocks to the same camera position | viewer | moved, it found that unlocking lost the place, which is fixed |
| `session-lock.spec.ts`: the lock screen checks the typed password in the app | viewer | moved, it found that unlocking lost the place, which is fixed |
| `settings-blocks.spec.ts`: switching an inspector block off takes it off the task | viewer | proven by `live-ai-record.spec.ts`: a model under its accuracy floor warns, and each switch takes its block away, red when the switch is ignored |
| `settings.spec.ts`: rebinding J in Settings changes the key shown on Skip for now | guided | kept, moved to the live address where it opened a review |
| `slide-top-bar.spec.ts`: every control in the slide top bar is reachable and works from the keyboard | viewer | moved to `live-viewer-frame.spec.ts` (every control in the top bar works from the keyboard) |
| `slide-top-bar.spec.ts`: the popovers also close on an outside click | viewer | moved to `live-viewer-frame.spec.ts` (every control in the top bar works from the keyboard) |
| `stage-canvas-colour.spec.ts`: the compare panes paint the canvas colour in both themes | viewer | moved, the same test opens the live address |
| `submit-keeps-viewer.spec.ts`: a direct link to the submitted address still shows the dialog | guided | gone, `old-review-addresses.spec.ts` proves that the address lands in the live viewer |
| `swipe-side-by-side.spec.ts`: dragging the swipe line moves the split and zooming keeps both halves on the same view | viewer | moved to `live-maps.spec.ts` (the maps and the swipe line) |
| `swipe-side-by-side.spec.ts`: Side by side shows each set in its own pane and the panes pan and zoom together | viewer | proven by `compare-pane-sets.spec.ts` (each pane of one slide shows its own result set), old test deleted, linked panes by `compare-engine.spec.ts` |
| `tablet-layout.spec.ts`: the inspector is a bottom sheet that steps through peek, half and full | viewer | moved to `live-viewer-frame.spec.ts` (on a tablet), it found cut tool buttons, which are fixed |
| `tablet-layout.spec.ts`: the review buttons are between 52 and 60 px tall | viewer | moved to `live-viewer-frame.spec.ts` (on a tablet), it found cut tool buttons, which are fixed |
| `tablet-layout.spec.ts`: the top bar is 56 px tall and the dock buttons are 56 px | viewer | moved to `live-viewer-frame.spec.ts` (on a tablet), it found cut tool buttons, which are fixed |
| `tools-layout.spec.ts`: Review lays the tools out as Bottom dock | viewer | proven by `dock-magnification-bar.spec.ts` (the docked viewer puts the bar at the top right), old test deleted |
| `tools-layout.spec.ts`: Review lays the tools out as Left rail | viewer | proven by `viewer-mock-layout.spec.ts` (the live viewer docks its rail beside the slide), old test deleted |
| `type-badge.spec.ts`: only low certainty turns amber and carries a mark | guided | moved, the same test opens the live viewer |
| `type-badge.spec.ts`: the type and the certainty share one row at 1024 px | cells, guided | moved, the same test opens the live viewer |
| `type-badge.spec.ts`: the type and the certainty share one row at 1280 px | cells, guided | moved, the same test opens the live viewer |
| `type-badge.spec.ts`: the type and the certainty share one row at 1440 px | cells, guided | moved, the same test opens the live viewer |
| `viewer-minimap.spec.ts`: clicking the faded map still opens the whole-slide peek | viewer | proven by `minimap-drag-pan.spec.ts` (a plain click still opens the whole slide), old test deleted |
| `viewer-minimap.spec.ts`: clicking the map opens the whole-slide peek | viewer | proven by `minimap-drag-pan.spec.ts` (a plain click still opens the whole slide), old test deleted |
| `viewer-minimap.spec.ts`: dragging the viewport rectangle moves the view and does not open the peek | viewer | proven by `minimap-drag-pan.spec.ts` (dragging the view box pans the main view), old test deleted |
| `viewer-minimap.spec.ts`: the area map shows a dot for each cell of the area | viewer | dropped, the old dots stood at invented places and the live map gets no cells, see the amendment of ADR 0398 (every viewer screen draws the slide through one engine stage) |
| `viewer-minimap.spec.ts`: the full viewer shows the reading map on a region and hides it on the whole slide | viewer | proven by `stage-minimap-texts.spec.ts` (hidden at the whole slide, shown once zoomed in), old test deleted |
| `viewer-minimap.spec.ts`: the map fades once the pointer is within 40 px and clears again beyond | viewer | moved to `live-area-cues.spec.ts`: the map fades while the pointer is near it and clears again beyond |
| `viewer-minimap.spec.ts`: the map moves to the compact area map when a cell is zoomed to 20x or more | viewer | moved to `live-viewer-navigation.spec.ts` (the small area map at high power) |
| `viewer-model-warnings.spec.ts`: a task whose typer passes every rule shows no block | viewer | proven by `live-ai-record.spec.ts`: a model above its floor does not warn, red when it always warns |
| `viewer-model-warnings.spec.ts`: a task whose typer scores under the accuracy floor shows the model warnings block | viewer | proven by `live-ai-record.spec.ts`: a model under its accuracy floor warns, red without the warnings |
| `viewer-tools.spec.ts`: a click on the peek goes there and the view back key returns | viewer | moved to `live-viewer-navigation.spec.ts` (a click on the whole slide goes there) |
| `viewer-tools.spec.ts`: a tap on Z latches the peek with a return hint until Z again | viewer | moved to `live-viewer-navigation.spec.ts` (the whole slide shows while Z is held) |
| `viewer-tools.spec.ts`: every viewer tool scene opens from the prototype index, part 1 | viewer | proven by `old-review-addresses.spec.ts` (every review link of the prototype index), old test deleted |
| `viewer-tools.spec.ts`: every viewer tool scene opens from the prototype index, part 2 | viewer | proven by `old-review-addresses.spec.ts` (every review link of the prototype index), old test deleted |
| `viewer-tools.spec.ts`: every viewer tool scene opens from the prototype index, part 3 | viewer | proven by `old-review-addresses.spec.ts` (every review link of the prototype index), old test deleted |
| `viewer-tools.spec.ts`: every viewer tool scene opens from the prototype index, part 4 | viewer | proven by `old-review-addresses.spec.ts` (every review link of the prototype index), old test deleted |
| `viewer-tools.spec.ts`: holding Z peeks at the whole slide until the key is released | viewer | moved to `live-viewer-navigation.spec.ts` (the whole slide shows while Z is held) |
| `viewer-tools.spec.ts`: the edge cues point off screen and fly back to the previous area | viewer | moved to `live-area-cues.spec.ts`: the cues at the edge name the previous and next area with the distance and fly there |
| `viewer-tools.spec.ts`: the minimap leaves the corner the ruler is in, and travel shows the route | viewer | proven by `area-nav-live.spec.ts` (] starts a flight with a route line), old test deleted. Leaving the corner of the ruler has no live test |
| `viewer-tools.spec.ts`: the minimap opens the whole-slide peek and Esc returns | viewer | moved to `live-viewer-navigation.spec.ts` (the whole slide shows while Z is held) |
| `viewer-tools.spec.ts`: the progress ring opens the whole-slide peek | viewer | moved to `live-viewer-navigation.spec.ts` (the whole slide shows while Z is held), it found a progress window that stayed open, which is fixed |
| `viewer-tools.spec.ts`: the ruler adds M1, and Remove takes it away with Undo | viewer | proven by `measurement-list.spec.ts` (each ruler line joins the list and can be removed), old test deleted |
| `viewer-tools.spec.ts`: the tier pill opens the model picker, and Accept adds the proposals | viewer | proven by `auto-region-best.spec.ts` (the best model), old test deleted, the counts were a script |
| `work-off-the-page.spec.ts`: lining up two slides runs in a worker that ends with the answer | viewer | moved, the same test opens the live address through `compare-open.ts` |
| `zone-gallery.spec.ts`: a zone is gone through by keyboard and every decision is saved | viewer | moved, `zone-gallery.spec.ts`: Rest look right agrees with every open cell of the open zone by key, red when the key does nothing |
| `zone-gallery.spec.ts`: a zone is gone through by mouse and every decision is saved | viewer | moved, `zone-gallery.spec.ts`: a zone where the AI is unsure opens at its first open cell |
