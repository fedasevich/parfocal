# Tests that fail by chance

Task TEST-065 (the tests fail only when the app is wrong). Read on 2026-12-25 from the job logs of the last finished ci runs on main, from 2026-12-17 to 2026-12-24.

## Before

The logs show 27 different tests that failed and then passed on the second try, 40 times in total. Runs without any browser job or with expired logs are not counted, so the real number can be higher.

| Test | Runs with a second try | Cause | Fixed |
|---|---|---|---|
| [ui] › e2e/small-modal.spec.ts › the open modal passes axe in light | 3 | The scan ran while the window still faded in, so grey text was measured on a half drawn background | yes, in TEST-064 (`bc650291`), after the last run of the list |
| e2e/shared-cursor.spec.ts › a sharer's cursor shows in a compare pane and a compare user's cursor reaches a follower | 3 | A real fault: a cursor at rest was sent once, and a colleague whose slide was not ready yet never saw it | yes, the cursor repeats every 5 seconds |
| e2e/skeleton-shapes.spec.ts › the project slides table skeleton rows use the columns of its header | 3 | The columns were measured once, before the page had settled | yes, the test waits until they agree |
| e2e/study-replay.spec.ts › a recorded session replays the slide and the screen of the moment under the playhead | 3 | The test jumped to 4.5 seconds after the reload. With the slide files 5 seconds late the first camera was recorded 3.9 to 4.5 seconds after the reload, so at that moment there was no slide yet. The app was right | yes, the test jumps to the last recorded camera |
| e2e/area-nav-live.spec.ts › ] starts a flight with a route line, a key press cancels it where it is and a second ] skips to the area | 2 | The flight lasts under a second and was over before the test looked at its target | yes, in TEST-064 (`ed169091`), 5 of 5 on a processor slowed 5 times |
| e2e/engine-viewer.spec.ts › the guided review draws the real slide and pans and zooms it | 2 | The test could not fail for the right reason: guided review has no H key, so its drag never moved the slide, and it passed only because the zoom before it still ran. On a slow machine the zoom had ended | yes, the test waits for the camera to rest, holds Space as the hint on the screen says and checks the distance moved |
| e2e/search-objects.spec.ts › typing A1 C1394 into the search box lands on the cell in the viewer | 2 | Two titles, "A1 C1394" and "A1/C1394", give the same output folder, so the test that ended first deleted the folder of the other | yes, the titles differ, and the guard refuses such pairs |
| e2e/skeleton-shapes.spec.ts › the project tasks table skeleton rows use the columns of its header | 2 | The columns were measured once, before the page had settled | yes, the test waits until they agree |
| e2e/skeleton-shapes.spec.ts › the retention form skeleton lines up with the page that replaces it | 2 | A box was read before the skeleton had one | yes, in TEST-064 (`d63c7645`) |
| e2e/add-result-set.spec.ts › a CSV of cells dropped on the slide is previewed as points, checked, mapped and imported | 1 | The "added" message lives 3.2 seconds and the test looked for it after three other checks | yes, the test waits for the message from the moment the file is ready |
| e2e/annotate-split-merge.spec.ts › an expert splits an AI cell along a drawn line in one batch and undo brings it back | 1 | A real fault: undo right after a split was sent before the server had named the new part, so the part stayed | yes, in PILOT-115 (`f403b830`) |
| e2e/app-tour.spec.ts › chapter 7 plays on the app, ringing every control: Review as reviewer B and as a viewer | 1 | The test gave the last step 1.5 seconds to close and then waited for a bubble that had closed later. The place of the bubble was also read once | yes, the test follows the place the tour stores |
| e2e/comment-mention-reach.spec.ts › a #Region name reaches the same region for a reader who cannot see every region | 1 | The camera was called still before the flight had begun | yes, the test waits until the camera has left and then until it reaches the same place |
| e2e/disagreements-optimistic.spec.ts › an adjudication press paints quickly @budget | 1 | The limit is 100 ms and single presses on the ci machines took 23 to 147 ms, once 637 ms, so both of two presses could be slow | yes, three presses instead of two, the limit is the same |
| e2e/disagreements.spec.ts › signing with single sign-on shows the signed version, and v2 needs a reason | 1 | The page was opened again while the test signed, then the screen changed and the test was old | yes, in TEST-064 (`83f95a3f`), 3 of 3 on a processor slowed 5 times |
| e2e/folder-order.spec.ts › folders can be dragged, moved from the menu, set to start collapsed, and keep working with slide drag | 1 | The menu of the row before was still closing, so two menus had the same item | yes, the test waits until the menu is gone |
| e2e/issue-pages.spec.ts › guided review shows the shared banner for a real lost connection and for the scene | 1 | A real fault: a part of the app that failed to load in a short loss of connection reloaded the whole page as soon as the connection was back, so the work on the screen was gone and no message said why. Repeats every time on a processor slowed 5 times | yes, in the app: the part is asked for again and the page stays |
| e2e/job-window.spec.ts › cancelling a run stops every unfinished slide and Undo brings the run back | 1 | The app opens the jobs tray by itself after a cancel, and the test pressed the button at the same moment and closed it | yes, the test waits for the tray |
| e2e/layout-shift.spec.ts › the map fills in and staging areas appear as the job streams while the view stays put | 1 | A real fault: the first picture was drawn for a guessed stage size and jumped to the measured size about 100 ms later on a slow machine | yes, the size is measured before the first picture |
| e2e/measurement-list.spec.ts › in Annotate a drawn region joins the layers tree and the measurement list keeps rulers | 1 | Not reproduced. The key P and the first click followed the opening at once | yes, the test waits for the camera to rest and for the polygon tool |
| e2e/minimap-drag-pan.spec.ts › dragging the minimap's view box pans the main view live with grab cursors and no dimming | 1 | A real fault: the map moved away under the pointer during a drag | yes, in TEST-064 (`a1f3a816`) |
| e2e/skeleton-frames.spec.ts › the home skeleton holds the continue card, the start tiles and the side cards | 1 | A box was read before the card had one | yes, in TEST-064 |
| e2e/task-outputs.spec.ts › a task that is still in review has no dataset, report or data files in its row menu | 1 | Two real faults: a task said "Assigned" until its states had arrived, also when it was signed off, and the menu of an annotate task showed the items of a review task until its details had arrived. The test picked its row by the wrong word | yes, both in the app, each with a new test |
| e2e/task-timer.spec.ts › reviewing a slide and signing it out sends slide, area and cell times | 1 | The first click waited longer than the test had time, later the test was old | yes, in TEST-064 (`83f95a3f`), 3 of 3 on a processor slowed 5 times |
| e2e/team.spec.ts › Nudge sends, marks the row and Undo takes it back | 1 | The items of a menu were counted once, before the menu had opened | yes, by the lead in `menuHas` |
| e2e/viewer-minimap.spec.ts › clicking the faded map still opens the whole-slide peek | 1 | The place of the map was read before it had come to rest | yes, the test moves the pointer to the place the map has now |
| e2e/whole-slide-sharp.spec.ts › on a normal screen › the whole slide map picture is at least as wide as the dialog, aligned with its areas | 1 | A press longer than 350 ms counts as holding Z and closes the map on release, and a busy browser makes the test press that long. Shown with a press of 400 ms | yes, the test holds Z down |

Found while working, not in the ci list:

- `packages/viewer-engine/browser/tile-fade.spec.ts` runs only on a Mac with a graphics card and fails when the Mac is busy, because the fade gives up after slow frames on purpose. At a load of 8 to 12 the code of `01171e4d` drew 1, 1 and 1 frames and the code of 2026-12-25 drew 5, 1 and 2, where the test asks for 4. TODO: measure on a quiet Mac and make the test independent of the load.
- `e2e/team.spec.ts`, the old Done tab lands on My work, failed every time from `be8690b5` (PILOT-120, keep a refused address value from coming back) on, because the address was cleaned before the redirect read it. This was a real fault and is fixed in the app.

## How to repeat

`PARFOCAL_E2E_SLOWDOWN=5` in front of `playwright test` slows the processor of every page 5 times. Each test fixed here passed 5 times in a row that way, or 4 times slowed for the longer ones. The exception is chapter 1 of the tour, where one of 5 starts of the browser itself took 30 seconds on a busy Mac.
