# Result: press to paint for a decision, a retype and a disagreement press

- Date: 2026-12-07
- Backlog: PILOT-018 (decisions, cell type changes and disagreement presses feel instant)
- Kind: baseline
- Commit: the PILOT-018 commit on branch worktree-agent-ac37a63be785cb22a, measured from the working tree before and after the change
- Environment: the Mac the agent runs on (Darwin 24.6, Chrome through Playwright, headless, 1440 by 900), the built app served by `vite preview --mode e2e` with the fake API (`PARFOCAL_PUBLIC_FAKE_API=all`). Not the deployed app. The deployed app was not measured, because an agent session on app.parfocal.eu was not set up for this run, so the under 100 ms target on the deployed app is still unmeasured.
- Data: the fake scenario slides of review task RT-14, no PHI. A crowded variant adds 1500 synthetic regions (and 1500 decided answers) to the objects and decisions responses.

## Question

Where does the time go between pressing a decision key and the next paint, and does a press take under 100 ms. PROTO-260 (decisions and retypes show at once, save in the background) already made decisions and retypes optimistic, yet the owner still finds them slow. The disagreement queue and the adjudicator view were never optimistic.

## Method

Spec `apps/web/e2e/press-timing.spec.ts` and `apps/web/e2e/disagreements-optimistic.spec.ts` (tag `@budget`). A capture phase keydown listener records the event time stamp. A mutation observer watches the changed value (the current object, the type bar, the resolved count or the decided count). Press to paint is the time from the key stamp until the next animation frame and message after that change. Long tasks come from a `longtask` performance observer. Commands:

- `PARFOCAL_PRESS_EXTRA=1500 PARFOCAL_PRESS_THROTTLE=4 pnpm exec playwright test e2e/press-timing.spec.ts -g decision --workers=1` (1500 extra regions, CPU slowed 4 times through the DevTools protocol)
- `PARFOCAL_PRESS_LATENCY=150 pnpm exec playwright test e2e/disagreements-optimistic.spec.ts -g "paints quickly" --workers=1` (each write to the queue or adjudication waits 150 ms before it is answered, a stated simulated latency, not a measured one)

Before is the code at the start of PILOT-018. After is the same specs on the changed code. Every number is one press in milliseconds, five presses per review case and two per disagreement case.

## Results

Review decision press (guided mode, key k), milliseconds per press.

| Case | Before | After |
| --- | --- | --- |
| 3 objects, normal CPU | 67, 26, 21, 19, 20 | not rerun |
| 1500 extra regions, normal CPU | 70, 46, 44, 55, 51 | not rerun |
| 1500 extra regions, CPU 4 times slower | 542, 333, 332, 268, 257 | 202, 158, 133, 129, 155 |

Long task time inside the press window, 1500 regions, CPU 4 times slower: before 527, 257, 279, 217, 206 ms, after 133, 63, 60, 59, 58 ms.

Cell retype press (key 4 and 3 on the cells slide, 3 cells), milliseconds per press: normal CPU 28, 9, 9, 11, 10. CPU 4 times slower 71, 55, 47, 47, 57. No long tasks. Not changed by this task.

Disagreement presses with a simulated write latency of 150 ms, milliseconds per press.

| Press | Before | After |
| --- | --- | --- |
| Decide in the disagreement queue (resolved count changes) | 176, 173 | 39, 24 |
| Decide in the adjudicator view (decided count changes) | 167, 178 | 9, 24 |

Before, a disagreement press waited for its write and for the refetch. Browser specs with a two second delay on every write confirm the change shows before the response (resolved count, outline settled, decided count), a forced failure rolls the change back and shows a banner with Try again, and Try again saves it. All 7 specs in `disagreements-optimistic.spec.ts` pass, the 55 specs of `disagreements.spec.ts` and `decision-saves-background.spec.ts` still pass.

CPU profile of the 4 times slower run in the dev server, share of the time in app code per press: the object dots of the guided card (`ObjectDots`) took about 540 ms, the region tags on the slide (`StageSlideMarks`) about 170 ms and `answer` in the guided card about 45 ms, which looked up each object with a linear search for every dot.

## Interpretation

- The queue itself is not the cost. The write into the cache, the ordered send and the background refetch are cheap. The time goes into React rendering the whole review screen after each cache write. Every press renders one button per region in the object dots and one tag per region on the slide, and each dot did a linear search of all objects. The cost grows with the number of regions, which is why it shows on a slow computer with many objects and not with three.
- Changes: each object dot and each region tag is memoised and gets stable props, the dots use a set for skipped objects, and the guided card finds objects through an index. The 4 times slower, 1500 region run went from a median of about 330 ms to about 155 ms. It is still over 100 ms in that extreme case, so the deployed measurement is still to do.
- Assumption: the real deployed slowness is this render cost plus the real network time of anything outside the decision queue. Not verified on the deployed app.
- The disagreement queue and adjudicator view now write into the cache first, send in order and roll back a refused write with a Try again banner, reusing the decision queue's pattern in `optimistic-queue.ts`.
- Not changed: the `listDecisions` refetch after the queue drains (it does not block a press), the pin layer lookups (`findResult` in the profile, only with comment pins) and `useReviewSession` rebuilding the decisions map on every render.
