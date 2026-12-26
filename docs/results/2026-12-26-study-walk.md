# Study walk, 2026-12-26 (PILOT-145, the usability study works from the first to the last goal)

One participant joined by link on the fake API at 1440 by 900 and went through consent, the ten round 5 goals, the last questions and the thank you page. Then the moderator's console was read. The fake project is a relabelled seeded project, so whether a goal text fits the slides of a real study project was not judged.

## Goals

| Goal | What the browser did | Result |
| --- | --- | --- |
| Open the slide to review | Opened the slide from the list | Success noticed |
| Go to the least sure place | Opened the first zone | Success noticed |
| Answer four unsure cells | Answered four cells of a zone | Success noticed |
| Change a cell to immune | Set a cell's type to Immune | Success noticed |
| Look at the whole slide | Zoomed in, held Z and let go | Success noticed |
| Compare two slides | Picked the second slide in the slide picker | Success noticed |
| Add new scans | Chose Upload slides on the study folder | Success noticed |
| Finish the review | Submitted the slide | Success noticed |
| Settle a disagreement | Opened a region and pressed Disagree | Success noticed |
| Outline a tumor area | Drew a closed polygon | Success noticed |

The walk is `apps/web/e2e/study-round5.spec.ts` with `study-round5-walk.ts`. A participant joins by link and completes goals 1 to 5 in one test (1.1 minutes) and 6 to 10, the last questions and the thank you page in another (1.0 minute). The second part skips ahead to goal 6 after consent. The walk is scripted and finds controls partly by test id, so it shows that each goal can be finished and is noticed, not that a person finds the way. In the first walk by hand, goals 3 to 10 were given up.

No goal text and no success check was changed.

## Faults fixed

Each has a case in `apps/web/e2e/study-recovery.spec.ts` or `apps/web/test/study-reload.test.ts` that failed on the old code. The thank you page case failed there because the old page has no element to read, and its text claimed "saved" whatever the upload did.

1. The task bar covered the magnification bar and the bottom of the right panel. The app now ends above the bar.
2. A reload in the middle of a goal reset clicks, keys, first click and the check's starting point.
3. A browser Back after a goal left no way back to the study. A bar now offers it.
4. Typed notes, ratings and the last questions were lost on reload or Back.
5. A participant who joined by link and closed the tab was told the link was used, and had no way to go on.
6. One refused upload stopped every later upload.
7. A reload lost up to one minute of the recording. It is now written when the page is left.
8. A reload right after a goal ended could leave the participant on a finished goal. The thank you page said the answers were saved while they were still unsent, and nothing retried them after a reload.

The two clicks in the "I can't find it" dialog still count as the goal's clicks, as before. `docs/decisions.md` asks whether to change that.

The console's "Download results" button held only the sessions of this browser. It moved into "Run a session in this browser" and is named so.

## Moderator side

The participant row showed Done with 10 of 10 and the time. Per task and per participant figures, notes, final answers and SUS matched what was entered. The stored recording held no typed note. Replay and the console's counting are covered by `study-console.spec.ts`, `study-replay.spec.ts` and `study-results.spec.ts`, which pass. The study backup is a server job with no screen and no download. The 79 API tests of the study files pass. The backup is covered by the 7 tests of `test_study_backup.py`, and `workers/deploy/tests/test_modal_app.py` checks its scheduled run (not run here).
