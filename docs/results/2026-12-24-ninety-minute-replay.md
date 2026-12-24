# A 90 minute study replay

- Date: 2026-12-24
- Backlog: PILOT-098 (a clearer study replay)
- Kind: local benchmark

## Question

Can the replay open and scrub a session with 90 minutes of constant panning without holding every slide picture in memory?

## Method

`apps/web/e2e/study-replay-long.spec.ts` writes a made-up recording of 90 minutes into the browser's trace store. It has one picture of 38.5 KB a second for the first 80 minutes, then the mark for the picture limit. Each second also has 20 pointer moves and a page change of 10 KB, which is close to the 0.66 MB of log a minute in a real 8 minute recording. The test opens the replay, jumps to 10 places and compares the colour of the shown picture with the colour made for that second. The heap is read after a garbage collection. It does not include the pictures held as blobs, which have their own limit of 48 MB.

The server was measured apart, with the test client, local Postgres and local MinIO, on 270 picture parts and 90 log parts, 219 MB gzipped together.

## Results

| Measure | Before | Pictures inside the log | Pictures in their own parts |
| --- | --- | --- | --- |
| Time to open, from the browser's own store | 0.54 s | 0.91 s and 1.01 s | 0.42 s and 0.48 s |
| Heap after opening | 317 MB | 80 MB | 79 MB |
| Most heap over 10 jumps | not measured | 81 MB | 81 MB |
| Slowest jump until the right picture shows | not measured | 0.38 s and 0.45 s | 0.21 s and 0.31 s |

| Server measure | Value |
| --- | --- |
| Pages for the whole log | 2 |
| Log response size | 11.7 MB |
| Time for the whole log | 0.32 s |
| One picture part | 1.04 MB in 0.03 s |

## Limits

Two runs of the new code and one of the old code and of the server, all on the owner's Mac. The network was not part of it, so a real connection adds the download of the log at opening, about 12 MB, and about 1 MB for each picture part. The deployed app was not measured.
