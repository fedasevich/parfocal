# Result: time to measure 100,000 cells per region

- Date: 2026-12-26
- Backlog: PILOT-155 (a table of measurements per region)
- Kind: benchmark
- Commit: the commit that adds this file
- Environment: Apple M4, macOS, Python 3.14, local Postgres with PostGIS in Docker, object storage of the test suite
- Data: made-up squares, rings and cells, no slide and no PHI

## Question

Does the table of one result set with 100,000 cells answer fast enough to wait for on screen?

## Method

`apps/api/tests/test_region_measurements.py` writes a real cell summary and calls `GET /api/result-sets/{id}/region-measurements` through the test client. The rings came from a throwaway test with the same helpers. Each ring row is three calls in a row.

## Results

| Regions | Points per region | Cells in regions | Plain join | With a grid of 64 by 64 |
|---|---|---|---|---|
| 200 squares | 4 | 100,000 | 2.02 s | 0.76 s |
| 200 rings | 1,000 | 49,805 | 2.86 s, 2.70 s, 2.70 s | 0.82 s, 0.66 s, 0.67 s |
| 1 ring | 5,000 | 14,015 | 0.36 s, 0.10 s, 0.10 s | 0.71 s, 0.39 s, 0.36 s |

## Interpretation

The grid keeps every measured case under one second on this machine and costs about a quarter of a second when there is only one region. The deployed database was not measured and is probably slower.

## Follow-ups

TODO: measure a real slide in the deployed app.
