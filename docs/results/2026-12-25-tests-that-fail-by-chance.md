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

- `packages/viewer-engine/browser/tile-fade.spec.ts` ran by the real clock and counted every frame of the last 200 ms, also frames that were no fade. The last draws come 300 to 480 ms after the tiles, so it drew 1 frame in 3 of 3 runs at a load of 14. Now the harness gives the fade a clock that moves one step per frame and counts the frames in which one tile is half faded. It drew 13 in 5 of 5 runs, and 2 with the fade cut to 20 ms, which fails the test as it should.
- `apps/web/e2e/annotate-many-objects.spec.ts` with 5,000 AI objects ran into its limit in the accessibility check. The page holds 51,207 elements, 10 for each row. The check had axe describe every element that passed, 47.6 MB of text, which took 15 to 21 seconds on the Mac and 106 to 135 seconds on a processor slowed 5 times. It now keeps only the violations and still walks the whole page. The test takes 4 seconds, and 13.5 seconds slowed 5 times. A nameless button added to a page is still found. A finding for the app remains: the list of AI objects draws all rows, so a person with a keyboard has 5,000 stops to pass.
- `packages/viewer-engine/browser/budgets.spec.ts`, longest task after a jump on `CMU-1.tiff`: 95.5 ms in ci run 51692522579 against 24.2, 50.5, 23.0, 54.8 and 36.2 ms in the five runs before. The engine changed between the last two, so both versions were measured on the Mac, 5 times each: 7.4 to 13.8 ms (middle 12.4) with the change and 7.3 to 20.5 ms (middle 12.1) without. This is no slowdown that the Mac can see. The whole job was slow, with 302 ms to a sharp image against 227 ms. The number is the fastest of a few jumps, now of seven instead of three, and the log prints all seven. The limit is the same.
- `e2e/team.spec.ts`, the old Done tab lands on My work, failed every time from `be8690b5` (PILOT-120, keep a refused address value from coming back) on, because the address was cleaned before the redirect read it. This was a real fault and is fixed in the app.

## How to repeat

`PARFOCAL_E2E_SLOWDOWN=5` in front of `playwright test` slows the processor of every page 5 times. Each test fixed here passed 5 times in a row that way, or 4 times slowed for the longer ones. The exception is chapter 1 of the tour, where one of 5 starts of the browser itself took 30 seconds on a busy Mac.

## The guard

`apps/web/test/spec-risks.test.ts` reads every file in `apps/web/e2e` and refuses six patterns: a test without any check, a value read once right after an action, a fixed wait right before a check, a check that something is absent right after a page load, answers held in a list, and two titles that share one output folder. On 2026-12-25 the list of old cases has 75 single reads, 44 fixed waits and 1 held list in 72 files. No test is without a check and no titles collide. The list may only get shorter.

## Long paths on the real server

Six tests in `apps/e2e/tests` follow what a person does and read the database afterwards. They run in `pnpm test:e2e`, so in the e2e job of ci. Every one passed at normal speed and with the processor slowed 5 times (`PARFOCAL_E2E_SLOWDOWN=5` works in `apps/e2e` now too).

| File | Path | What is checked on the server |
|---|---|---|
| `review-to-sign-off.spec.ts` | Open a task from My work, decide four cells, answer the opinion, submit, settle the disagreement, sign off, download the decisions | Each stored decision, answer and reason, the opinion, the submit time, the checksum, and that the file holds exactly what was pressed. A late decision is refused |
| `annotate-two-people.spec.ts` | Two experts draw on one layer, undo, redo and reload | The stored outlines equal the drawn ones for both people, and each shape has its author |
| `compare-alignment.spec.ts` | Turn one of two slides, open the pair again, clear | The rotation is stored for this person and this pair, and is gone after Clear |
| `export-drawn.spec.ts` | Draw three shapes, take one back, export, sign off, export the dataset | The GeoJSON and the dataset hold exactly the two shapes |
| `connection-loss.spec.ts`, shapes | The server stores a shape, but its answer is lost, and another shape is drawn offline | Three shapes and three rows, none twice. With a new key on each send the test fails with a fourth row |
| `connection-loss.spec.ts`, decisions | The same with three decisions | All three are stored once the connection is back |

Two more paths came later on 2026-12-25. Both passed at normal speed and with the processor slowed 4 times (33 and 17 seconds, 56 and 28 seconds slowed).

| File | Path | What is checked on the server |
|---|---|---|
| `reopen-regions.spec.ts` | Redraw one region, split one, merge two, answer all, submit, reopen, redraw again, undo the split, submit again | The export holds the outlines of each round, the submit time is cleared by the reopen and set anew, and the four answers are kept |
| `settled-outlines.spec.ts` | Two reviewers redraw, split and answer differently, the owner settles each region in the queue, signs and freezes a dataset | The dataset holds exactly the settled outlines and areas, `objects.csv` holds the counts and queue decisions, and Dice is the value worked out by hand, 0.909 |

The two reviewers of the second path answer through the API, the owner uses the screen. Drawing to a dataset was already covered by `export-drawn.spec.ts`.

A third path came last: `compare-results.spec.ts`. A researcher zooms in, opens compare, picks one of two uploaded result sets for each pane, reloads and closes compare. Each pane must hold its own set and the camera must stay at its place every time. It passed 2 of 2 at normal speed (20 and 15 seconds) and 2 of 2 slowed 4 times (29 and 25 seconds). `reopen-regions.spec.ts` answers no merged region any more and passed 2 of 2 slowed 4 times as well.

The whole suite then ran once at normal speed: 29 of 30 tests passed in 5.3 minutes. The one that failed was `settled-outlines.spec.ts`. It pressed the last "Use this outline", and the order of two reviewers with the same number follows their random ids, so on a fresh server it can pick the wrong outline. It finds the outline by its author now and passed 2 of 2, and once slowed 4 times.

What they found, all fixed:

- After a disagreement was settled, the sign-off window still said "1 disagreement not resolved" and its button stayed off, for as long as the window was open. The window kept a reading of up to 30 seconds before.
- The task list of a project said "GeoJSON null" for a result set without a version.
- A reload in compare showed the slide at half the magnification. The address keeps the zoom against the size of the pane, and it was not written again when the pane became half as wide. It is now.
- Compare on a folder with one slide left the right pane empty, without a menu of result sets. It shows the same slide now.
- The menu of result sets in a pane, and the window that sets up a compare, never showed how many regions and cells a set has, because the line was always empty. They show it now, with the file name when a set has no version, so two uploads of one format can be told apart.
- The reviewer was asked to answer a region that was merged into another one.
- The single sign-on test failed on every Mac, because Chrome offers a passkey there and the test never answered.

## Tests that prove nothing

A script looked for tests without a check, checks that cannot fail, copies, names that no longer exist in the app, and checks for absence on an empty page.

Removed, each with its proof:

| Test | Proof |
|---|---|
| `viewer-steps-live.spec.ts`, the top bar of a project has no report entry | The words "Open report" are nowhere in the app, so no change of the app can make it fail |
| `loader.test.ts`, the old proposal keyframes are gone | The four names are only in this test |
| `guided-review.spec.ts`, a slide is reviewed with the keyboard alone | With every decision in the viewer switched off it stayed green, and four tests of `guided-final-form.spec.ts` turned red |
| `guided-review.spec.ts`, answering moves on, and the Submit dialog gates the submit | The same run |

Three lines that looked for names that no longer exist (`inspector-popout` twice, `cell-type-hint`) went too.

Made real: 16 checks said that something is absent right after a page load, when nothing is on the page yet. Two were proved by breaking the app. With a maintenance banner that never leaves, and with a measurement shown in every thread, the old tests stayed green and the new ones fail. The guard refuses this pattern now, and its list of old cases is empty.

### Suspicions from a second reader

Gemini read the unit tests in batches and listed tests that may prove nothing. I went through its first three batches (`about-task.test.ts` to `dataset-filters.test.ts`) and through some of the lines on copies and unused code in the later unit test batches, and proved each change. The unit test lines of batches 4, 5, 6, 8, 9 and 10 were checked later the same day, 62 in all, and each has a mark in [the list](2026-12-25-test-suspicions.md). Batches 11 and later hold only browser tests, which are checked separately.

Of the 62, 16 were already done in the first pass. Of the other 46, 28 were real and are fixed, 8 were wrong and 10 are left. No fault in the app turned up. More code that only tests used is gone, 83 lines: `ingestFailureView`, `oneClickTiers`, `serverDecoderBytes`, `focusSpots`, `focusHome` and the package entry `src/index.ts` with `src/dependencies.ts`.

Code that only its own tests used is gone together with the tests: import and export of annotation files, grouping rules, promotion, provenance and ingest counts, and the functions `undoTarget`, `clearPrompt`, `needsClearConfirmation`, `filteredActivity`, `unreadIn`, `assignSlides`, `mappingText`, `guidedBindings`, `resolveBindings`, `remoteProgress` and `anchorSelector`. The proof is that no file the app loads imports them, and the type check passes without them. `layerRows` and `classKeyBindings` are also used by tests only. They stay, because other tests check live code through them.

| Test | What changed | Proof |
|---|---|---|
| Smart select, a right click inside the live outline still cuts it | Removed | With every right click made a positive point it stayed green, and "a right click or alt+click is a negative point that cuts the object" turned red |
| Proposals, four tests repeated for ten tools | Each runs once, 36 repeats removed | `proposals.ts` reads neither the tool nor the source, so the ten runs were the same |
| Hover preview, clearing and pressing | It never pressed. Now it does both | Red when a press keeps the pending outline |
| Layers, source tells hand-drawn shapes from model ones | It had no model shape. Now it has one | Red when every shape counts as drawn by hand |
| Best view, waits past the old six seconds | It waited 20 ms. Now it waits 6.5 s on a test clock | With a limit of 6 seconds the old test stayed green and the new one fails |
| Best view, a bounded wait of two minutes | It read a constant. Now it runs the wait | Red with a limit of 15 minutes |
| Live batch, stops after dispose | Now a change arrives after dispose | Red when the listeners stay |
| Comments, a layer finds its members | It asked only for a missing layer | Red without the layer branch |
| Linked cursor, after panning and zooming | It never zoomed | Red when the zoom of one pane is read wrong |

Six more tests were copies. For each one I broke the behaviour after the removal, and the test named here turned red. For the unknown project tab I name the twin without a run.

| Removed copy | Test that still guards it |
|---|---|
| Both tests of `shortcut-issues.test.ts` | `settings.test.ts`, "a key already used in the same place offers to swap or take it" and "a key the browser keeps is refused", with the two extra checks moved there |
| `guided-check.test.ts`, a sample scope leaves the rest out | "a score scope keeps only the stored objects, in the stored order" |
| `slips-round-five.test.ts`, the top bar time | `round-four-wording.test.ts`, "the last or only slide of a review counts its own minutes" |
| `viewer-tools.test.ts`, the minimap leaves a corner | `minimap-weights.test.ts`, "the measuring scene moves the map to the bottom left" |
| `lenient-search.test.ts`, the project tab falls back | "a good value survives next to a bad one" in the same file |

Kept on purpose: the PostHog and remote arm functions, `flagProblems`, `scrubUrl`, `chipFor` and `decisionKeyActions`. Only tests call them today, but they belong to planned work or guard live data.

## A screen that only tests open

The addresses `/tasks/.../guided`, `/cells` and `/submitted` with `scene=`, and the scripted full viewer, still draw the first version of the review screens. People get the live viewer instead. 193 tests in 63 files, 3,733 lines, open these old screens (counted by a script that reads the addresses, so a few can be missing). With every decision in the live viewer switched off, all 42 tests of `guided-review.spec.ts` stayed green.

This hid a real fault. The task timer, the time per cell, the share of the screen that the controls cover, and the survey after a submit were wired only to the old screens. So no review time was recorded in the app that people use, and the KPI page had nothing to show from it. They work in the live viewer now, and `task-timer.spec.ts` and `survey-timing.spec.ts` test them there.

Whether the old screens go is a question in [decisions](../decisions.md).

## The slowed runs

85 spec files of the viewer, review, guided and annotation screens ran in six parts with the processor slowed 5 times, one worker, 61 minutes in all.

| Part | Passed | Failed | Minutes |
|---|---|---|---|
| aa | 42 | 0 | 6.7 |
| ab | 77 | 0 | 11.1 |
| ac | 42 | 6 | 7.8 |
| ad | 60 | 0 | 9.4 |
| ae | 79 | 0 | 9.8 |
| af | 100 | 0 | 15.9 |

No test failed because of the slowdown. The six failures come back at normal speed and also with the app source from before this work:

- Four tests of `guided-card-parts.spec.ts` did not know the "AI says" part that PILOT-116 (the redesign without the bar) added to the card. Main has already repaired them.
- Two tests of `decisions-both-modes.spec.ts` find a real layout fault on the old scripted full viewer. In a window of 1280 by 1100, open the Objects tab with `scene=objects`, choose T5 and press X. The foot of the panel then takes all the height (615 to 1100) and the object list is 0 pixels high, so no other object can be chosen. It is not fixed, because it depends on the question about the old screens.

### The changed specs, slowed 4 times

The 209 app specs changed since 2026-12-23 that still exist ran in nine parts at 4 times slower, one worker, on this Mac while another agent worked on it: 1,241 tests, 88.8 minutes, 5 tests failed.

| Test | Cause | Fix |
|---|---|---|
| `app-tour.spec.ts`, chapter 9 | The mark that says which place is ringed was read once while the tour measured again | A waiting check. 5 of 5 slowed |
| `issue-states.spec.ts`, every enabled button, parts 3 and 4 | The next page was opened before the fake API of the last one had started, and its one reload cancelled the load. A trace named the reload inside MSW, so it is not in the app people use | Wait for the badge that shows the fake API has started. 20 of 20 slowed |
| `stage-wheel-pinch.spec.ts`, the cell parts | The whole slide button left between "is it visible" and "where is it", and the second question waits for ever | Both read in one step. 6 of 6 slowed |
| `cell-hover-card.spec.ts`, the frame budget | A frame budget cannot hold on a processor slowed 4 times. It ran in the shared run of ci | Tagged `@budget`, so ci runs it apart. The 5,000 cells list of `layers-tree.spec.ts` got the same tag |

### The riskiest specs, three times

The 30 specs with the most cases in the list of the guard ran three times each at normal speed: 777 runs, 29.2 minutes. One test failed, all three times: the finger test of `outline-copy.spec.ts`. It tapped where an outline point was while the camera still flew. It passes slowed, because the camera is at rest by then. It waits for the camera now and passed 8 of 8.

The guard no longer counts an awaited promise that was started before the action, such as `(await saved).status()`, because that value cannot change any more. With that and 25 single reads turned into waiting checks, the list went from 68 files with 73 single reads, 40 fixed waits and 1 held list to 46 files with 17 single reads, 40 fixed waits and 1 held list.

Two more things came up in the last full runs and are open:

- "logout ends the session" in `login.spec.ts` failed once with `net::ERR_ABORTED` on the logout address and passed in three more runs. Probable cause, from reading: a request of the page that is being left gets a 401, and the app then opened its sign-in page, which cancels the log out address. The app no longer does that once a page is leaving. It was not reproduced on the real stack.
- The first page is 380,526 bytes against a limit of 380,000. The source from before this work measures 380,544, so it was over already.

## Counts

The "after" column was counted at the end of the task, as lines that start with `test(` or `it(`. For `apps/web/test` this way gives 11 more than the way the "before" number was counted, so the real drop there is slightly larger.

| | Before | After |
|---|---|---|
| Tests in `apps/e2e` | 23 | 32 |
| Tests in `apps/web/e2e`, as written | 1,721 | 1,673 |
| Tests in `apps/web/test`, as written | 2,664 | 2,549 |
| Time of `pnpm test:e2e` on this Mac | 6.5 min | 5.3 min, 30 tests ran and one of them stopped early on its failure |
| Lines in `apps/web/e2e` | 51,573 | 51,617 |
| Lines in `apps/web/test` | 88,024 | 86,705 |
| Lines in `apps/web/src` that only tests used | | 1,216 fewer |
