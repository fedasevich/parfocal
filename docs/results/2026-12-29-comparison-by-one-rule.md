# Result: both models of a comparison are counted by one rule, and 4,000 cells match in 0.03 s instead of 58

- Date: 2026-12-29
- Backlog: PILOT-207
- Kind: benchmark
- Commit: the commit that adds this file
- Environment: macOS on Apple silicon, Python 3.14 of the repository, other tests running (load 13 to 25)
- Data: invented cells and regions with fixed random seeds, and the test database

## Question

Can the numbers of "Score another model" be trusted, and how long does the matching hold up the server?

## Results

The original result set scored again as if it were another model gave cells 1 correct and 3 wrong in the original column, and 1 correct and 2 wrong in the new one. The original column counted decisions, the new one matched outlines by position. Now both columns are matched by position against the same final layer, and the same result set gives the same numbers.

| Cells on each side | Before, s | After, s |
|---|---|---|
| 500 | 0.98 | 0.00 |
| 1,000 | 3.95 | 0.01 |
| 2,000 | 16.08 | 0.01 |
| 4,000 | 57.78 | 0.03 |

One pair of regions with 1,000 corners each took 2.3 s and takes 0.44 s. The work now runs beside the event loop, so other requests go on.

In 1,500 random slides with cells, regions, ignored objects and two classes the matched pairs and counts were the same as before. In random pairs of shapes, 3,000 less the pairs of a shape with itself, the overlap was the same to the last digit. A shape compared with itself gave 0.98 to 1.02 before when it crossed itself, and gives exactly 1 now.

By hand, on 8 invented objects: 4 true positives, 1 false positive, 2 false negatives, precision 0.800, sensitivity 0.667, F1 0.727, and Cohen's kappa 0.731 for one pair of reviewers. The app gives the same.

## Limits

Comparisons stored before this change keep their old original column. Run them again to compare. Regions with thousands of jagged corners still take long, 76 s for a pair with 5,000 random corners, which no real outline has shown.

## Follow-ups

- The owner decides how a missed object with two different classes counts in the overall row (`docs/decisions.md`).
