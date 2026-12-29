# Result: a very full slide holds up the server for at most 0.1 s while its objects are built, instead of 0.9 s

- Date: 2026-12-29
- Backlog: PILOT-208
- Kind: benchmark
- Commit: the commit that adds this file
- Environment: macOS on Apple silicon, Python 3.14.11, load 3 to 13 from other work on the same Mac
- Data: invented regions and cells with fixed random seeds. The database reads are replaced by prepared rows, so the times hold only the building of objects and files.

## Question

How long does a slide with 2,000 regions of 500 points or 50,000 cells hold up every other request, and does a slide with 50 objects pay for the change?

## Results

"Whole" is the time of the step. "Held" is the longest time another coroutine had to wait for its turn, measured by one that wakes every millisecond. Each number is the median of three runs with the old and the new code in turn, and each run is the median of five calls, or 100 calls for 50 objects.

| Step | Whole before, ms | Whole after, ms | Held before, ms | Held after, ms |
|---|---|---|---|---|
| Object list, 2,000 regions | 353 | 225 | 353 | 20 |
| Object list, 50,000 cells | 559 | 533 | 284 | 97 |
| Shared layer page, 2,000 regions | 241 | 220 | 241 | 23 |
| Shared layer page, 5,000 of 50,000 cells | 37 | 35 | 28 | 15 |
| 100 chosen cells of 50,000 in one file | 90 | 12 | 90 | 3 |
| 100 chosen cells of 50,000 in many files | 99 | 30 | 2 | 1 |
| Evaluation objects, 50,000 cells | 385 | 359 | 289 | 40 |
| Training files, 2,000 regions | 675 | 684 | 456 | 41 |
| Training files, 50,000 cells | 1,210 | 1,196 | 927 | 44 |
| Training counts without files, 2,000 regions | 662 | 231 | 453 | 42 |
| Training counts without files, 50,000 cells | 1,212 | 456 | 921 | 46 |
| Zip of the files, 2,000 regions | 859 | 861 | 860 | 2 |
| Zip of the files, 50,000 cells | 459 | 460 | 460 | 2 |

The backlog task names longer times, 1.1 s to 2.5 s. They were taken in another run, and the old code was measured again here.

A thread costs about 0.05 ms per cell file, and a slide with 50 cells in about 50 files took 4.8 ms instead of 2.4 ms when every file went to a thread. So a step goes to a thread only above 50 objects, and a cell file only above 16 KB. With that rule, without the waking coroutine, the median of 200 calls in three runs in turn was:

| 50 objects | Before, ms | After, ms |
|---|---|---|
| Object list, regions | 1.62 | 1.38 |
| Object list, cells in about 50 files | 2.40 | 2.39 |
| Shared layer page, regions | 0.81 | 0.80 |
| Shared layer page, cells in about 50 files | 2.02 | 2.04 |
| Evaluation objects, cells in about 50 files | 2.14 | 2.15 |
| Training files, regions | 2.16 | 2.24 |
| Training files, cells in about 50 files | 2.63 | 2.70 |

The old and the new code gave the same answer in all 9,000 comparisons, 1,500 random cases for each of the object list, the chosen cells, the shared layer page, the evaluation objects, the training files with their manifest, and the content of the zip. The cases hold broken and empty outlines, holes, several parts, repeated and missing numbers, hidden classes and scores, and filters.

## Limits

- FastAPI writes the answer as JSON on the main thread in one call. That took 46 ms for the object list of 2,000 regions (20 MB), 93 ms for the list of 50,000 cells (32 MB), and 145 ms for the shared layer page of 2,000 regions. Its check of the answer took under 0.1 ms. A thread would not help, because the call was not split and Python lets no other thread run during it.
- The score quality of an evaluation with 50,000 cells took 104 ms on the main thread and now runs beside it as well.
- Building the final layer moved to a thread too, but its time was not measured.
- Times with a real database and storage, and in production, were not measured.
