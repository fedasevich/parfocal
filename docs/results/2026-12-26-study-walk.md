# Study walk, 2026-12-26 (PILOT-145, the usability study works from the first to the last goal)

One participant joined by link on the fake API at 1440 by 900 and went through consent, the ten round 5 goals, the last questions and the thank you page. Then the moderator's console was read. The fake project is a relabelled seeded project, so whether a goal text fits the slides of a real study project was not judged.

## Goals

| Goal | What was tried | Result |
| --- | --- | --- |
| Open the slide to review | Opened the slide from the list | Success noticed |
| Go to the least sure place | Opened the zone card | Success noticed |
| Answer four unsure cells | Answered one cell, reloaded, gave up | Check state was lost on reload, fixed. Four answers were not completed by hand |
| Change a cell to immune | Read the goal and start screen, gave up | Completion is covered by `study-change-type.spec.ts`, not run here |
| Look at the whole slide | Read the goal and start screen, gave up | Not completed by hand |
| Compare two slides | Read the goal and start screen, gave up, went back from the rating screen | Back left the participant with no way to the study, fixed |
| Add new scans | Read the goal and start screen, gave up | Completion not tried |
| Finish the review | Read the goal and start screen, gave up | Completion not tried |
| Settle a disagreement | Read the goal and start screen, gave up | Completion not tried |
| Outline a tumor area | Read the goal and start screen, gave up | Completion not tried |

No goal text and no success check was changed.

## Faults fixed

Each has a case in `apps/web/e2e/study-recovery.spec.ts` or `apps/web/test/study-reload.test.ts`. The cases for the first six below and for the upload queue failed on the old code. The last three were written after the fix and were not run against the old code.

1. The task bar covered the magnification bar and the bottom of the right panel. The app now ends above the bar.
2. A reload in the middle of a goal reset clicks, keys, first click and the check's starting point.
3. A browser Back after a goal left no way back to the study. A bar now offers it.
4. Typed notes, ratings and the last questions were lost on reload or Back.
5. A participant who joined by link and closed the tab was told the link was used, and had no way to go on.
6. One refused upload stopped every later upload.
7. A reload lost up to one minute of the recording. It is now written when the page is left.
8. Clicks in the "I can't find it" dialog counted as the goal's clicks and first action. This changes click counts of given up goals only, compared with any earlier round 5 session.
9. A reload right after a goal ended could leave the participant on a finished goal. The thank you page said the answers were saved while they were still unsent, and nothing retried them after a reload.

The console's "Download results" button held only the sessions of this browser. It moved into "Run a session in this browser" and is named so.

## Moderator side

The participant row showed Done with 10 of 10 and the time. Per task and per participant figures, notes, final answers and SUS matched what was entered. The stored recording held no typed note. Replay and the console's counting are covered by `study-console.spec.ts`, `study-replay.spec.ts` and `study-results.spec.ts`, which pass. The study backup is a server job with no screen and no download, and it was not run.
