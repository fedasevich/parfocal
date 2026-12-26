# Result: page speed, draft numbers from an interrupted run

- Date: 2026-12-26
- Backlog: PILOT-146 (the pages people use most open and react fast, measured before and after)
- Kind: benchmark
- State: DRAFT. The last run was stopped for the usage limit after 5 of 7 rounds, and the load average reached 30.6 in it. Do not quote its times. It must be repeated.
- Base code: 27468af7
- Environment: MacBook, headless Google Chrome at 1440 by 900, production build of `apps/web`

## Method

A small HTTP/2 server serves each build with brotli and passes `/api` to its own API process. It waits 40 ms before each answer. The bandwidth is not limited. The CPU is slowed 4 times through Chrome. Base and new code have their own server and API process and share one local Postgres. They take turns, and the order flips every round. A cold visit has an empty browser cache, a warm visit follows it in the same browser context.

The showcase seed was enlarged to a project of 200 slides by copying its slides, results and decisions with SQL. The review task has 118 slides, the evaluation 44, the dataset task 20 signed off slides. The viewer slide is CMU-1.ndpi.

Useful content is the time until a text of the page's own data is there. For the viewer it is the moment the slide stage says ready. The "review-tasks" page is the project's task list. `useful` is the median in ms with the lowest and highest value. `depth` is the longest chain of API requests that waited for each other, `long` is the ms in long tasks before useful content.

## Changes so far

- The project page and the AI runs page no longer load the viewer engine. Static JavaScript behind the project page fell from 3108 to 1464 KB raw.
- An evaluation measures all region areas in one query. The showcase task went from 84 to 30 statements.
- The disagreement queue reads the AI claims of all slides at once. It went from 133 to 28 statements, and one call from 83 to 30 ms. The answers of five tasks were byte for byte the same on both versions.
- The evaluation page asks for its numbers at once instead of after the task and the report.
- An NDPI slide opens from its tile index, about 0.2 MB, instead of about 3 MB of the slide file. The level table is asked for before the stage is on screen.

The early level table alone showed no gain in 3 rounds (viewer from a task, warm: 1876 before and 1799 after, viewer from a click: 1509 before and 1607 after). Only together with the tile index was the viewer faster in 4 rounds (1810 to 1618, and 1378 to 1290). Whether the early request earns its place is open.

A click right after the project page opens now has to load the engine itself, about 450 KB more code at that moment.

## Interrupted run, 5 or 6 rounds, load 3.7 to 30.6

```
load 3.7 7.9 30.6
home cold base n=6 useful=922 (644-1063) requests=182 kb=656 code=148 codeKb=606 api=32 apiKb=48 depth=3 long=536
home warm base n=5 useful=902 (602-1056) requests=26 kb=20 code=0 codeKb=0 api=24 apiKb=17 depth=3 long=524
home cold new n=6 useful=962 (656-1070) requests=182 kb=656 code=148 codeKb=606 api=32 apiKb=47 depth=3 long=536
home warm new n=6 useful=890 (567-999) requests=25 kb=19 code=0 codeKb=0 api=23 apiKb=16 depth=3 long=505
my-work cold base n=5 useful=848 (699-1051) requests=171 kb=627 code=144 codeKb=599 api=25 apiKb=25 depth=3 long=423
my-work warm base n=5 useful=783 (580-1357) requests=23 kb=17 code=0 codeKb=0 api=21 apiKb=14 depth=3 long=430
my-work cold new n=5 useful=841 (677-1070) requests=169 kb=626 code=144 codeKb=599 api=23 apiKb=24 depth=3 long=438
my-work warm new n=5 useful=762 (575-922) requests=25 kb=21 code=0 codeKb=0 api=23 apiKb=18 depth=3 long=400
project cold base n=5 useful=1301 (1038-2142) requests=245 kb=1337 code=193 codeKb=1132 api=49 apiKb=201 depth=3 long=824
project warm base n=5 useful=1039 (848-2560) requests=26 kb=45 code=0 codeKb=0 api=23 apiKb=41 depth=3 long=627
project cold new n=5 useful=1104 (966-2128) requests=229 kb=879 code=177 codeKb=674 api=49 apiKb=201 depth=3 long=688
project warm new n=5 useful=1018 (858-1807) requests=26 kb=45 code=0 codeKb=0 api=23 apiKb=41 depth=3 long=700
review-tasks cold base n=5 useful=867 (826-1423) requests=238 kb=1188 code=193 codeKb=1132 api=43 apiKb=53 depth=3 long=492
review-tasks warm base n=5 useful=821 (750-1320) requests=45 kb=56 code=0 codeKb=0 api=43 apiKb=53 depth=3 long=434
review-tasks cold new n=5 useful=1015 (887-1425) requests=222 kb=730 code=177 codeKb=674 api=43 apiKb=53 depth=3 long=502
review-tasks warm new n=5 useful=913 (690-1310) requests=45 kb=56 code=0 codeKb=0 api=43 apiKb=53 depth=3 long=474
viewer-task cold base n=5 useful=2531 (2241-4281) requests=328 kb=18970 code=217 codeKb=1430 api=45 apiKb=60 depth=7 long=831
viewer-task warm base n=5 useful=2196 (1783-3182) requests=120 kb=18559 code=6 codeKb=0 api=43 apiKb=52 depth=7 long=761
viewer-task cold new n=5 useful=2214 (1885-3524) requests=326 kb=16603 code=215 codeKb=1428 api=45 apiKb=60 depth=7 long=766
viewer-task warm new n=5 useful=1957 (1632-2689) requests=108 kb=13660 code=6 codeKb=0 api=43 apiKb=53 depth=7 long=810
viewer-click warm base n=5 useful=1475 (1392-2064) requests=82 kb=4323 code=48 codeKb=401 api=24 apiKb=24 depth=3 long=328
viewer-click warm new n=5 useful=1366 (1273-2039) requests=94 kb=2187 code=62 codeKb=857 api=24 apiKb=24 depth=3 long=343
evaluation cold base n=5 useful=1927 (1261-6984) requests=191 kb=697 code=164 codeKb=673 api=25 apiKb=21 depth=4 long=386
evaluation warm base n=5 useful=1349 (980-6891) requests=27 kb=24 code=0 codeKb=0 api=25 apiKb=21 depth=4 long=389
evaluation cold new n=5 useful=1209 (888-4473) requests=191 kb=698 code=164 codeKb=673 api=25 apiKb=21 depth=4 long=391
evaluation warm new n=5 useful=1128 (720-5533) requests=27 kb=24 code=0 codeKb=0 api=25 apiKb=21 depth=4 long=394
dataset cold base n=5 useful=909 (704-2965) requests=154 kb=589 code=134 codeKb=577 api=18 apiKb=9 depth=3 long=310
dataset warm base n=5 useful=795 (595-2203) requests=20 kb=12 code=0 codeKb=0 api=18 apiKb=9 depth=3 long=295
dataset cold new n=5 useful=882 (705-2439) requests=154 kb=589 code=134 codeKb=577 api=18 apiKb=9 depth=3 long=312
dataset warm new n=5 useful=920 (624-2051) requests=20 kb=12 code=0 codeKb=0 api=18 apiKb=9 depth=3 long=299
admin-people cold base n=5 useful=805 (628-991) requests=182 kb=710 code=165 codeKb=700 api=15 apiKb=6 depth=2 long=486
admin-people warm base n=5 useful=893 (568-915) requests=17 kb=9 code=0 codeKb=0 api=15 apiKb=6 depth=2 long=582
admin-people cold new n=5 useful=998 (635-1211) requests=182 kb=710 code=165 codeKb=701 api=15 apiKb=6 depth=2 long=617
admin-people warm new n=5 useful=930 (590-1395) requests=17 kb=10 code=0 codeKb=0 api=15 apiKb=6 depth=2 long=567
admin-audit cold base n=5 useful=995 (699-1113) requests=179 kb=733 code=165 codeKb=700 api=12 apiKb=30 depth=2 long=689
admin-audit warm base n=5 useful=902 (567-1400) requests=14 kb=33 code=0 codeKb=0 api=12 apiKb=30 depth=2 long=680
admin-audit cold new n=5 useful=957 (665-1057) requests=179 kb=733 code=165 codeKb=701 api=12 apiKb=30 depth=2 long=700
admin-audit warm new n=5 useful=917 (552-970) requests=14 kb=33 code=0 codeKb=0 api=12 apiKb=29 depth=2 long=697
```

## Next

- TODO: repeat the whole run on a quiet Mac.
- TODO: measure the tile index with and without the early level table, and drop the early request if it adds nothing.
- TODO: add `web.project-page-gzip-bytes` to `perf-budgets.json`. `route-chunks.test.ts` already asks for it and fails until then.
- TODO: compare pixels of an NDPI slide opened both ways, and run the evaluation, viewer and download browser tests.
- TODO: add this file to the results README, and run `scripts/verify-changed.sh`.
