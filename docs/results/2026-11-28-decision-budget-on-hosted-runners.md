# Result: the decision to next object budget on hosted runners

- Date: 2026-11-28
- Backlog: TEST-061 (the browser shards of main CI pass twice in a row)
- Kind: benchmark
- Commit: 728a11f8 with and without the fix of this task, and eleven older commits from 708a71ea to 3167db5b
- Environment: GitHub hosted `ubuntu-24.04` runners, image 20261122.23.1, Google Chrome 158.0.8127.36 headless with software rendering. The CPU differs by job: Intel Xeon 6975P-C, AMD EPYC 9V74, AMD EPYC 9V45, AMD EPYC 7763 and Intel Xeon Platinum 8370C.
- Data: the fake annotate task on the `tumor_044` fixture slide, objects C1 to C5

## Question

Since 2026-11-25 `apps/web/e2e/decision-next-object.spec.ts` (a decision in the guided check puts the next object on screen within budget) failed most main runs at 128 to 137 ms against the 126 ms limit of `app.decision-next-object-ms`. Did the app get slower, and is the limit right for a hosted runner? The limit was three times a 42 ms baseline from an Apple M4, and its entry still asked for a hosted-runner number.

## Method

- A temporary workflow on throwaway branches checked out one commit per job and ran `PARFOCAL_MAIN_PATH_ROUNDS=6 pnpm exec playwright test e2e/decision-next-object.spec.ts --grep @budget --workers=1` two or three times in `apps/web`. Each run is 24 decisions after a warm-up page. A failed run is retried once, so some jobs have more runs.
- The budget step of 20 earlier main runs was read from their logs, 6 before the scan power limit and 14 after it, with 23 measurements in those 14 because a failed test is retried. Those runs use 2 rounds, so 8 decisions.
- A second temporary spec wrapped the WebGL draw calls and logged every frame between the key press and the second animation frame, on 728a11f8 with and without the scan power limit of PROTO-073 (guided steps stop at the scan power).

## Results

Median and fastest of the decisions of each run, in ms.

| Code | CPU | Runs | Median | Fastest |
|---|---|---:|---|---|
| main on 2026-11-21 to 2026-11-23, before the scan power limit | not logged | 6 | 89 to 103 | 51 to 101 |
| main from 2026-11-24, with the limit | not logged | 23 in 14 runs | 134 to 212 | 51 to 202 |
| 728a11f8 | Xeon 6975P-C | 3 | 141 to 143 | 81 to 134 |
| 728a11f8 without the scan power limit | Xeon 6975P-C | 2 | 103 to 104 | 51 to 96 |
| 9c539852, with the scan power limit | Xeon Platinum 8370C | 4 | 213 to 218 | 130 to 208 |
| 39b11458, with the scan power limit | EPYC 7763 | 3 | 203 to 204 | 123 to 185 |
| 728a11f8 with the fix | Xeon 6975P-C, 4 jobs | 12 | 102 to 119 | 48 to 100 |
| 728a11f8 with the fix | EPYC 9V74 | 3 | 106 | 51 to 60 |
| 728a11f8 with the fix | EPYC 7763 | 5 | 140 to 147 | 82 to 137 |

The frame log on a Xeon 6975P-C:

| Code | Zoom at rest | Draw calls per frame | Time between flight frames |
|---|---:|---:|---:|
| 728a11f8 | 0.0, one slide pixel per screen pixel | 13 | 52 to 58 ms |
| 728a11f8 without the scan power limit | 1.42 | 12 | 37 to 45 ms |

Single decisions cluster near 51, 103, 140 and 205 ms. A run passed the old limit only when one of its eight decisions fell in the 51 ms cluster. Main run 45696795410 passed with a median of 143 ms on one 50.7 ms decision.

The Chrome update from 157 to 158 on 2026-11-25 did not move the number: main run 45452319190 on Chrome 157 already had a median of 141 ms.

## Interpretation

- The time is a count of software-rendered frames. A frame costs 40 to 55 ms on the fast runners and about 1.4 times that on an EPYC 7763 or a Xeon 8370C.
- The scan power limit made each frame slower. The camera now rests at one slide pixel per screen pixel, and the objects sit near x 480 of the slide, so the 1,100 pixel wide stage reaches past the left slide edge. The background skip of [ADR 0402](../adr/0402-the-viv-route-draws-the-slide-once-per-change.md) (the Viv route draws the slide once per change) only applied to views that lie inside the slide, so the low resolution background was drawn again under tiles that already covered it. That is the thirteenth draw call and about 15 ms per frame.
- The fix compares the tiles with the part of the view that lies over the slide. The median on the fast runners went from 141 to 143 ms back to 102 to 119 ms, which is where it was before the limit. The golden image suite (135 tests) and the viewer engine browser suite (159 tests) pass with it on a runner.
- With the fix an EPYC 7763 still measures a fastest decision of 131 to 137 ms in four of five runs. The 126 ms limit was three times a hardware GPU number and never held on that runner class, so it was wrong for the runner. The budget now takes 137 ms as its baseline and 205 ms as its limit, which is one more frame on the slowest class.
- Assumption: a Xeon 8370C with the fix behaves like the EPYC 7763. No job with the fix landed on one.

## Follow-ups

- `perf-budgets.json` holds the new baseline and limit, and the entry's request for a hosted-runner number is closed.
- The fastest of eight decisions is a weak check, because one decision in the 51 ms cluster hides seven slow ones. Asserting the median would catch a one-frame regression. That changes the rule of [ADR 0353](../adr/0353-main-path-budgets-are-a-p95-after-a-warm-up.md) (CI keeps the fastest of several), so it is `TODO` for the owner.
