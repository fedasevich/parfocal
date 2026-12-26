# Result: the evaluation opens about a quarter faster, the viewer about a tenth, and the project page loads half a megabyte less

- Date: 2026-12-26
- Backlog: PILOT-146 (the pages people use most open and react fast, measured before and after)
- Kind: benchmark
- Commit: before is e94cf740, after is the branch `pilot-146-page-speed`
- Environment: MacBook, headless Google Chrome through Playwright at 1440 by 900, production build of `apps/web`, API and Postgres on the same Mac
- Data: the showcase seed, enlarged by SQL copies to a project of 200 slides. Its review task has 118 slides, its evaluation 44 and its dataset task 20 signed off slides. The viewer slide is CMU-1.ndpi

## Method

A small HTTP/2 server gave each build with brotli, passed `/api` to an API process of the same version and waited 40 ms before each answer. The bandwidth was not limited, so a saved byte shows less here than on a real line. The CPU was slowed 4 times through Chrome. Connection setup was not delayed.

Before and after took turns, and the order flipped every round. All 8 rounds count. The load average was 1.7 to 4.8, median 2.6. A cold visit has an empty browser cache. A warm visit follows in the same browser context.

Useful content is the first frame with the page's own data in it. For the viewer it is the moment the slide stage says it is ready. The API chain is the longest row of API requests that waited for each other before that. A review task has no overview page of its own, its address opens the viewer, so the task list of the project is measured beside it.

## Results

Each time is the median with the lowest and highest of 8. Where two numbers stand, the first is before and the second after.

| Page | Visit | Before, ms | After, ms | Requests | API requests | KB | API chain |
|---|---|---|---|---|---|---|---|
| Home | cold | 634 (599 to 660) | 642 (637 to 669) | 181 | 32 | 655 | 3 |
| Home | warm | 560 (541 to 609) | 578 (565 to 598) | 26, 25 | 24, 23 | 20, 19 | 3 |
| My work | cold | 614 (596 to 633) | 618 (597 to 638) | 169 | 24 | 626 | 3 |
| My work | warm | 517 (509 to 537) | 518 (513 to 544) | 25 | 23 | 21 | 3 |
| Project, 200 slides | cold | 912 (888 to 938) | 896 (882 to 903) | 244, 228 | 49 | 1335, 878 | 3, 4 |
| Project, 200 slides | warm | 864 (809 to 928) | 816 (765 to 854) | 26 | 23 | 45 | 4, 3 |
| Task list of the project | cold | 828 (803 to 849) | 791 (750 to 815) | 237, 221 | 43 | 1187, 729 | 3 |
| Task list of the project | warm | 726 (704 to 731) | 690 (684 to 700) | 45 | 43 | 56 | 3 |
| Review task, opens the viewer | cold | 2056 (2024 to 2144) | 1882 (1859 to 1904) | 324, 320 | 45 | 18328, 15321 | 7 |
| Review task, opens the viewer | warm | 1794 (1770 to 1818) | 1608 (1524 to 1735) | 110, 108 | 43 | 16252, 13660 | 7 |
| Viewer from a click on a slide | warm | 1384 (1288 to 1386) | 1254 (1158 to 1273) | 82, 94 | 24 | 4323, 2187 | 3 |
| Evaluation with its report | cold | 1082 (1051 to 1200) | 858 (811 to 951) | 190 | 25 | 696, 697 | 4 |
| Evaluation with its report | warm | 964 (949 to 970) | 732 (712 to 836) | 27 | 25 | 24 | 4 |
| Dataset | cold | 713 (704 to 742) | 722 (712 to 731) | 159 | 20 | 597 | 3 |
| Dataset | warm | 622 (612 to 632) | 624 (607 to 664) | 22 | 20 | 13 | 3 |
| Admin, people | cold | 655 (615 to 669) | 642 (610 to 657) | 181 | 15 | 709 | 2 |
| Admin, people | warm | 570 (545 to 586) | 566 (551 to 636) | 17 | 15 | 9 | 2 |
| Admin, audit log | cold | 678 (647 to 713) | 686 (666 to 775) | 178 | 12 | 744 | 2 |
| Admin, audit log | warm | 598 (561 to 722) | 566 (558 to 605) | 14 | 12 | 44 | 2 |

The KB of a warm viewer visit vary with how many tiles were loaded when the count stopped.

| API route, 44 slides | Statements before | Statements after | Median ms before | Median ms after |
|---|---|---|---|---|
| Evaluation, called alone | 86 | 32 | 218 (213 to 297) | 200 (193 to 301) |
| Disagreement queue, called alone | 135 | 30 | 60 (56 to 73) | 26 (25 to 29) |

The route times are the median of 20 calls to each version in turn, one at a time, after one warm-up call, at a load average of 3.7. While the page loads, the two routes run beside its other requests on one API process and take as long as before: 285 and 313 ms for the evaluation, 163 and 171 ms for the queue, 16 visits each. So the shorter page time comes from asking earlier, and the fewer statements matter most where the database is further away. That was not measured.

## What changed

- The evaluation measured the areas of every slide and class with its own statement. One statement measures them all now. The disagreement queue asked five statements per slide and asks them once for all slides. For five tasks both versions gave byte for byte the same answers.
- The evaluation page asked for its numbers only after the task and then the report had arrived. It asks for them at once.
- An NDPI slide opens from the tile index that ingest already writes, about 0.2 MB, instead of about 3 MB of the slide file read piece by piece. Without a fitting index it reads the file as before. On CMU-1, Hamamatsu-1 and OS-1 both ways gave identical pixels in 180 windows: every level, all corners, all edges and the middle.
- The level table of a slide is asked for while the page is still being drawn. In 9 separate rounds this alone took a click from 1298 to 1258 ms, about one round trip, and a warm task from 1654 to 1604 ms. The gain is small.
- The project page and the AI runs page loaded the whole viewer engine because a download menu shared a file with the heatmap layer. They no longer do. The project page's static code fell from 3108 to 1463 KB raw.
- Writing the audit trail reads a person's pseudonym once per transaction. The showcase seed takes 14,513 statements, under its ceiling of 15,000.

## Where nothing was gained

- Home, My work, the dataset page and the admin lists are unchanged. They were the fastest pages and no request there was found to wait without need.
- The project page's own time barely moved. It saves about 457 KB, which this unlimited line does not show as time.
- What is left of the evaluation route is mostly the resampling for its confidence intervals, not the database.
- Other slide formats do not gain from the tile index change.

A click right after the project page opens now loads the viewer engine at that moment. Pointing at a slide link already starts that load.

## What keeps the gains

- `web.project-page-gzip-bytes` in `perf-budgets.json`, and `route-chunks.test.ts` refuses the viewer engine behind seven pages that do not show a slide.
- `test_query_counts.py` holds the evaluation and the disagreement queue to a fixed number of statements however many slides there are.
- `restart-intervals.test.ts`, `slide-opening.test.ts` and a pseudonym test in `test_audit.py`.
- No test holds the early start of the evaluation page's requests or the times themselves.
