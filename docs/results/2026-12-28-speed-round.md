# Result: the first speed round makes the evaluation 15 to 31 times cheaper, and its viewer change made the slide 1.4 s later on a slow computer until it was corrected

- Date: 2026-12-28
- Backlog: PILOT-181 (faster warm pages), PILOT-186 (the viewer shows what it has sooner) and PILOT-188 (the evaluation no longer blocks the server)
- Kind: production measurement and benchmark
- Commit: v0.150.2 (e2d998f6), v0.150.3 (a2cbde9f) and the correction b645bdfb
- Environment: `app.parfocal.eu`, headless Google Chrome on a MacBook on a home connection in Europe, 1440 by 900. The slow computer is the same Chrome with software drawing (SwiftShader) and the processor slowed 4 times
- Data: the seeded workspace, signed in as the agent test account. The review task has 7 slides

## Question

Which waits of the deployed app can go, and does each change do what it promised on a fast and on a slow computer?

## Method

`apps/web/e2e/deployed-speed.ts` with 7 warm rounds measured the deployed pages. For the viewer, builds of the web app were served from the Mac inside the browser against the live API, in alternating order, with every write refused. "Slide visible" is the moment the loading sign goes, "settled" the moment the stage says it is ready. The evaluation was timed in Python on the Mac with the old and the new code on the same inputs.

## Results

### The deployed pages

Medians in ms. The servers of the morning run happened to be near the database.

| Page | 26 Dec, v0.143.0 | 28 Dec 11:55 UTC, v0.150.2 | 28 Dec 13:28 UTC, v0.150.3 |
|---|---|---|---|
| Home | 770 | 345 | 439 |
| Project | 1322 | 425 | 638 |
| Viewer | 1305 | 1367 | 1543 |
| Review task | 2207 | 1699 | 1954 |
| Evaluation | 1289 | 546 | 1045 |

The next two releases the same day, 7 warm rounds each. The v0.150.5 run shared the Mac with two agents, which more than doubled the browser's share of the viewer and the task, so its ready times are too high there. The database column does not depend on the Mac.

| Page | v0.150.4, ready | Of that, database | v0.150.5, ready | Of that, database |
|---|---|---|---|---|
| Home | 425 | 186 | 439 | 158 |
| Project | 622 | 177 | 595 | 149 |
| Viewer | 1297 | 426 | 1770 | 290 |
| Review task | 1636 | 899 | 2064 | 476 |
| Evaluation | 866 | 579 | 584 | 167 |

v0.150.5 sends 7, 6 and 7 statements for the evaluation, its report and its queue instead of 34, 37 and 29 (PILOT-189), and no longer lets a commit that saved nothing hold up an answer (PILOT-190).

### The evaluation

All 2,795 numbers are the same to 1.7e-15.

| Task | Processor time before | After |
|---|---|---|
| 7 slides | 221 ms | 7.2 ms |
| 44 slides | 625 ms | 35.6 ms |
| 200 slides | 2,537 ms | 166 ms |

### The viewer on a slow computer

Median of 5 with lowest and highest, ms.

| | v0.150.2 | v0.150.3 | Corrected |
|---|---|---|---|
| Task slide visible | 3030 (2970 to 3150) | 4415 (4093 to 4961) | 2279 (2148 to 2539) |
| Task slide settled | 3030 (2970 to 3150) | 4942 (4681 to 5467) | 3083 (3028 to 3172) |
| Task drawings loaded | 5218 (5060 to 5224) | 3716 (3543 to 4189) | 1890 (1730 to 2155) |
| Viewer slide visible | 2790 (2770 to 2915) | 2276 (2050 to 2515) | 1919 (1848 to 1969) |
| Viewer slide settled | 2790 (2770 to 2915) | 4376 (4263 to 4588) | 2819 (2749 to 2854) |
| Viewer drawings loaded | 4836 (4773 to 5037) | 2608 (2072 to 2774) | 1462 (1414 to 1496) |

### The viewer on the Mac at normal speed

Median of 7 with lowest and highest, ms. Other tests ran on the Mac at the same time, so compare the columns and not the absolute times.

| | v0.150.2 | v0.150.3 | Corrected |
|---|---|---|---|
| Task slide visible | 2424 (2130 to 2861) | 1359 (1237 to 1775) | 1236 (1199 to 1332) |
| Task slide settled | 2424 (2130 to 2861) | 2238 (2068 to 2613) | 2271 (2127 to 2348) |
| Task drawings loaded | 2923 (2641 to 3499) | 1508 (1331 to 1849) | 1230 (1181 to 1342) |
| Viewer slide visible | 1879 (1794 to 2088) | 1002 (864 to 1177) | 948 (802 to 997) |
| Viewer slide settled | 1879 (1794 to 2088) | 1984 (1776 to 2151) | 1950 (1713 to 2017) |
| Viewer drawings loaded | 2353 (2228 to 2677) | 1069 (963 to 1303) | 704 (631 to 788) |

### First opens after a pause

Home was ready after 6.4 s on v0.150.3 at 13:53 UTC and after 4.6 s on v0.150.5 at 15:42 UTC, with `/api/me` answered after 4.9 and 3.4 s. Other tries were spoiled because a server was already awake. Before the move near Frankfurt it was 5.1 and 5.2 s, read by another script. Two more on v0.150.5 took 4.9 s at 15:54 UTC and 12.7 s at 16:06 UTC. The slow one made a new memory snapshot, by the Modal log, although this version already had one. One of the three samples of 27 December did the same, at 11.1 s. So the placement shows no loss, and it stays. Every release brings such starts back.

## Interpretation

- Placing the server with `modal.experimental.localized` puts it 11 to 13 ms from the database, measured by TCP connection time from inside both containers. Before that it was 18, 87 or 156 ms by luck. It is steadier and no faster than a lucky morning. Modal has no region in Germany, so the rest can only go by sending fewer statements.
- Opening the outlines while the slide was still settling let them compete with the slide for the processor. On a fast Mac this did not show. The full browser tests in CI, which draw in software, failed on it. So a change to what the viewer does while it opens is measured on a slow computer too.
- The corrected version asks for the outlines and drawings at the very start and draws them when the slide has settled.

## Follow-ups

- PILOT-189 (the evaluation page asks fewer questions) and PILOT-190 (a request that only reads answers before its commits).
- PILOT-191 (the other busy pages send few statements too).

## The wait after the last tile (PILOT-194)

Timed on 2026-12-28 with a marked build of v0.150.7 against the deployed API. On five slides from 15,374 x 17,497 to 131,072 x 100,352 pixels the visible tiles were loaded 150 to 240 ms after they were asked for, and the outlines and tools started another 200 to 300 ms later, when the tiles had faded in. On CMU-1-Small-Region, which has one level, Viv's background image also decodes the whole slide a second time, which took 690 ms.

The outlines and tools now start when the visible tiles are loaded. Median of 6 opens each, old and new taking turns, in ms.

| Review task | Outlines and tools | First camera rest | Picture seen |
|---|---|---|---|
| Normal speed, before | 1550 | 2036 | 937 |
| Normal speed, after | 1223 | 1720 | 952 |
| Slowed 4 times, software drawing, before | 1921 | 2863 | 1301 |
| Slowed 4 times, software drawing, after | 1736 | 2682 | 1276 |

On a slide of 130,546 x 57,440 pixels the tools start after 804 instead of 1110 ms at normal speed, and after 1328 instead of 1393 ms on the slowed computer (4 opens each). The ready mark of the stage now comes later in a task, 1838 instead of 1550 ms, because it waits for the flight to the first object, which starts earlier. So compare the outlines and not the ready mark across this change.

## The deployed pages on v0.150.7

Median of 7 opens on a quiet Mac at 17:26 UTC, ready in ms: Home 425, project 443, viewer 1265, review task 1498, evaluation 439.

## The deployed pages on v0.150.8

Median of 7 opens on a quiet Mac at 18:24 UTC, until the outlines and tools start: viewer 964 ms and review task 1130 ms. On v0.150.7 they started together with the ready mark, after 1265 and 1498 ms. `deployed-speed.ts` now stops at this moment, so its viewer and task numbers do not compare with the ready mark of v0.150.8, which is 1336 and 1880 ms.

## Why the access to a slide file takes 0.3 s (PILOT-196)

Asked 7 times each on v0.150.8 at about 18:40 UTC, time in the API: 320 ms (263 to 396) one second after the last request and 306 ms (251 to 389) nine seconds after it. The storage client drops idle connections after 5 seconds, so a new secure connection is not what costs the time. Its 7 statements explain about 85 ms at 12 ms each, and the rest, about 200 ms, is the wait for two small reads from R2, which already run at the same time and beside the permission check. Fewer statements would not help, because those reads take longer. Not measured on its own: the time of each R2 read.

## The deployed pages on v0.150.9

Median of 5 opens at 20:56 UTC on a quiet Mac, viewer and task until the outlines and tools start: home 388, project 485, viewer 917, review task 1112 and evaluation 492 ms. The differences to v0.150.8 (viewer 964, task 1130 ms) are within the spread. A slide sends 27 requests in place of 28 and a review task 36 in place of 37. Two annotate tasks with 1 and 2 slides each sent one status request on opening, and the new route answered the same as the single route for all 3 slides, in 10 statements.

## Requests of a task sent at once (PILOT-199)

Two production builds against the deployed API, 7 rounds each in turns on 2026-12-28 at 22:28 UTC, normal speed, medians with ranges in ms until the outlines and tools start. The list row starts from a loaded project page and goes to the address that a click in a task list opens.

| Way in | Before | After |
|---|---|---|
| A slide of a task from a list | 1177 (1029 to 1205) | 851 (800 to 890) |
| Direct link to a slide in a task | 977 (895 to 1509) | 957 (874 to 1194) |
| Direct link to a task | 1221 (1122 to 1789) | 1276 (1173 to 1683) |

Only the way from a list is faster. The two direct links stay within the spread. The slowed computer was measured only on the fake API, where the list gained about 200 ms at 4 times slower and the direct links gained nothing clear. After this measurement the early answers for outlines and layers were tied to one opening, so that a person who comes straight back never gets an old copy.

## The deployed pages on v0.150.12

At 23:55 UTC on 2026-12-28, until the outlines and tools start. A slide of a task opened from a list takes 881 ms (845 to 1144, 7 rounds), against 1177 ms for the code before it. Median of 5 opens by address: home 395, project 421, viewer 910, review task 1244 and evaluation 520 ms. The review task by address was 1112 ms on v0.150.9, so it may have become slower by about 0.1 s, which PILOT-201 looks into. The saves of PILOT-200 were not timed on the deployed app.

## What opens the slide goes first (PILOT-201)

Three production builds against the deployed API, 12 rounds each in turns on 2026-12-29, on a Mac busy with other tests (load 20), so all times are higher than above. Median until the outlines and tools start, in ms.

| Way in | v0.150.11 | v0.150.12 | What opens the slide first |
|---|---|---|---|
| A slide of a task from a list | 1385 (1129 to 1503) | 1200 (1117 to 1293) | 1160 (942 to 1302) |
| Direct link to a task | 1630 (1270 to 1869) | 1645 (1369 to 2102) | 1616 (1399 to 1731) |

The slower direct link that 5 rounds suggested is not confirmed, the three versions lie within 30 ms. The new order asks for the task, the slide access, the objects, the decisions and the opinion first, and for the panels after them. It is kept because it is at least as fast and simpler.
