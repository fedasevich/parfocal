# Result: the first visit loads 8 KB less before the first screen and 31 KB less before a project, and takes about the same time

- Date: 2026-12-29
- Backlog: PILOT-203 (the first visit loads less)
- Kind: local benchmark
- Commit: this commit, compared with b869b9d9
- Environment: production build of `apps/web` served on the Mac over HTTP/2 with brotli, the fake API answered by the same server, headless Google Chrome, 1440 by 900. Fast line is 50 Mbit/s and 20 ms, slow line is 1.6 Mbit/s and 150 ms, both set through the Chrome network emulation
- Data: the fake scenario and the synthetic slide

## Question

What does a first visit with an empty cache cost on sign-in, Home and a slide, and what can load later or be replaced?

## Method

`PARFOCAL_E2E_PORT=5281 node apps/web/e2e/first-visit.ts BUILT_APP 5` takes medians of 5 rounds. A screen is usable when its input, heading or slide stage is shown and no skeleton is left. The warm visit is a second page in the same profile. The Mac was busy with other agents (load 15 to 21) during the last pair of runs, which were made one after the other.

## Results

Bytes are what went over the line, in KB.

| Screen | Files | All bytes | Of that, script | Fonts | API |
|---|---|---|---|---|---|
| Sign-in | 80 to 83 | 513.4 to 505.6 | 360.8 to 353.0 | 108.8 | 0.1 |
| Home, fast line | 146 to 150 | 657 to 650 | 435.8 to 428.2 | 172 | 11 |
| Slide | 209 to 212 | 1791.5 to 1784.0 | 1440.1 to 1432.6 | 139 | 84 |
| Any of them, warm | unchanged | 7.6, 13.4 and 174.3 | 0 | 0 | unchanged |

Times in ms, before to after, from the last pair of runs.

| Screen and line | First paint | Usable | Warm usable |
|---|---|---|---|
| Sign-in, fast | 210 to 133 | 317 to 303 | 236 to 222 |
| Sign-in, slow | 2119 to 2098 | 3506 to 3470 | 643 to 630 |
| Home, fast | 181 to 190 | 361 to 370 | 229 to 202 |
| Home, slow | 2129 to 2102 | 3802 to 3790 | 482 to 496 |
| Slide, fast | 197 to 140 | 1204 to 1235 | 840 to 784 |
| Slide, slow | 2136 to 2102 | 11257 to 11232 | 1769 to 1819 |

Gzip level 6 sizes from `apps/web/test/route-chunks.test.ts`: the first page (JavaScript and CSS) went from 364,486 to 356,477 bytes, the project page from the recorded baseline of 487,918 to 456,740 bytes.

## What changed

The search address values, the overlay address, the settings section and the stored study run are read with `zod/mini`, so the classic `zod` entry with its JSON schema code no longer comes with the first page. A comparison of the old and new readers over 5,145 values found no difference.

## What was tried and dropped

Compiling the class merge tables of `cn` at build time was 5 KB smaller on its own, but in the app build it split the bundle into about 20 more files and made the first page 3.5 KB larger.

## What stays

- The `zod` core, about 12 KB compressed, is what `zod/mini` runs on.
- The tour chapters, about 10 KB compressed, load before Home is usable for the tour offer.
- The generated API client is one file, so a route cannot take only its own calls with it.
- The signed-in shell is part of the entry file, which the sign-in page loads too. Splitting it would add a request before Home.
- Fonts are 109 to 172 KB and are the largest part of a first visit after the script. Each weight is fetched when text uses it, and three are preloaded.
- The slide is bound by the viewer engine and the AI code, which it shows.

## Limit

`perf-budgets.json` holds the new sizes: first page 358,500, project page 461,300 and all code 3,873,000 bytes. They are checked with the unit tests.
