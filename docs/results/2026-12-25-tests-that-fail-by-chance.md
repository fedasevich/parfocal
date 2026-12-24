# Tests that fail by chance

Task TEST-065 (the tests fail only when the app is wrong). Read on 2026-12-25 from the job logs of the last finished ci runs on main, from 2026-12-17 to 2026-12-24.

## Before

The logs show 27 different tests that failed and then passed on the second try, 40 times in total. Runs without any browser job or with expired logs are not counted, so the real number can be higher.

| Test | Runs with a second try | Cause | Fixed |
|---|---|---|---|
| [ui] › e2e/small-modal.spec.ts › the open modal passes axe in light | 3 | TODO | no |
| e2e/shared-cursor.spec.ts › a sharer's cursor shows in a compare pane and a compare user's cursor reaches a follower | 3 | A real fault: a cursor at rest was sent once, and a colleague whose slide was not ready yet never saw it | yes, the cursor repeats every 5 seconds |
| e2e/skeleton-shapes.spec.ts › the project slides table skeleton rows use the columns of its header | 3 | The columns were measured once, before the page had settled | yes, the test waits until they agree |
| e2e/study-replay.spec.ts › a recorded session replays the slide and the screen of the moment under the playhead | 3 | TODO | no |
| e2e/area-nav-live.spec.ts › ] starts a flight with a route line, a key press cancels it where it is and a second ] skips to the area | 2 | TODO | no |
| e2e/engine-viewer.spec.ts › the guided review draws the real slide and pans and zooms it | 2 | TODO | no |
| e2e/search-objects.spec.ts › typing A1 C1394 into the search box lands on the cell in the viewer | 2 | TODO | no |
| e2e/skeleton-shapes.spec.ts › the project tasks table skeleton rows use the columns of its header | 2 | The columns were measured once, before the page had settled | yes, the test waits until they agree |
| e2e/skeleton-shapes.spec.ts › the retention form skeleton lines up with the page that replaces it | 2 | TODO | no |
| e2e/add-result-set.spec.ts › a CSV of cells dropped on the slide is previewed as points, checked, mapped and imported | 1 | TODO | no |
| e2e/annotate-split-merge.spec.ts › an expert splits an AI cell along a drawn line in one batch and undo brings it back | 1 | TODO | no |
| e2e/app-tour.spec.ts › chapter 7 plays on the app, ringing every control: Review as reviewer B and as a viewer | 1 | TODO | no |
| e2e/comment-mention-reach.spec.ts › a #Region name reaches the same region for a reader who cannot see every region | 1 | TODO | no |
| e2e/disagreements-optimistic.spec.ts › an adjudication press paints quickly @budget | 1 | TODO | no |
| e2e/disagreements.spec.ts › signing with single sign-on shows the signed version, and v2 needs a reason | 1 | TODO | no |
| e2e/folder-order.spec.ts › folders can be dragged, moved from the menu, set to start collapsed, and keep working with slide drag | 1 | TODO | no |
| e2e/issue-pages.spec.ts › guided review shows the shared banner for a real lost connection and for the scene | 1 | TODO | no |
| e2e/job-window.spec.ts › cancelling a run stops every unfinished slide and Undo brings the run back | 1 | TODO | no |
| e2e/layout-shift.spec.ts › the map fills in and staging areas appear as the job streams while the view stays put | 1 | TODO | no |
| e2e/measurement-list.spec.ts › in Annotate a drawn region joins the layers tree and the measurement list keeps rulers | 1 | TODO | no |
| e2e/minimap-drag-pan.spec.ts › dragging the minimap's view box pans the main view live with grab cursors and no dimming | 1 | TODO | no |
| e2e/skeleton-frames.spec.ts › the home skeleton holds the continue card, the start tiles and the side cards | 1 | TODO | no |
| e2e/task-outputs.spec.ts › a task that is still in review has no dataset, report or data files in its row menu | 1 | TODO | no |
| e2e/task-timer.spec.ts › reviewing a slide and signing it out sends slide, area and cell times | 1 | TODO | no |
| e2e/team.spec.ts › Nudge sends, marks the row and Undo takes it back | 1 | TODO | no |
| e2e/viewer-minimap.spec.ts › clicking the faded map still opens the whole-slide peek | 1 | TODO | no |
| e2e/whole-slide-sharp.spec.ts › on a normal screen › the whole slide map picture is at least as wide as the dialog, aligned with its areas | 1 | TODO | no |

Found while working, not in the ci list:

- `packages/viewer-engine/browser/tile-fade.spec.ts` runs only on a Mac with a graphics card and fails when the Mac is busy, because the fade gives up after slow frames on purpose. At a load of 8 to 12 the code of `01171e4d` drew 1, 1 and 1 frames and the code of 2026-12-25 drew 5, 1 and 2, where the test asks for 4. TODO: measure on a quiet Mac and make the test independent of the load.
