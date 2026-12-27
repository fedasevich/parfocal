# Result: the deployed app opens in 0.8 to 2.2 s when warm and in about 5 s after a pause (6 to 7 s before v0.143.1), and where Modal places the server decides the database time

- Date: 2026-12-26
- Backlog: PILOT-151 (the deployed app answers fast where people wait)
- Kind: production measurement
- Commit: the server ran v0.143.0 (198cd1e7) throughout. The changes are on the branch `pilot-151-live-speed` and are not deployed
- Environment: `app.parfocal.eu`, headless Google Chrome on a MacBook on a home connection in Europe, 1440 by 900. Modal function `web-eu` in region `eu-west`, Neon in Frankfurt
- Data: the seeded workspace, signed in as the agent test account. The project has 26 slides, the task 7

## Method

`apps/web/e2e/deployed-speed.ts` opens existing pages by their address, one at a time. It refuses every write inside the page, so nothing changed. It reads the browser's request timing, the `Server-Timing` header and, separately, `modal app logs`. Ready means the first frame with the page's own data, or the slide stage saying it is ready.

The shares follow the chain of requests that waited for each other, walked back from the moment the page was ready. It is an estimate: a request can end just before another without being its cause. "Network" also holds the wait inside Modal. The medians of the shares do not add up to the median of the whole.

A first run gave ready times in steps of 500 ms, because Playwright's `waitFor` polls that slowly. Those ready times are thrown away. The warm table comes from a second run that checks on every frame. The two first opens were taken before that fix, so their ready times can be up to 0.5 s too long, and the request times beside them are exact.

## Warm opens

7 rounds after one warm-up, browser cache on, 15:47 to 15:50 UTC. Milliseconds, median with lowest and highest.

| Page | Ready | Browser and files | Network and queue | API code | Database | API requests |
|---|---|---|---|---|---|---|
| Home | 770 (576 to 859) | 136 | 196 | 4 | 336 | 29 |
| Project | 1322 (809 to 1634) | 171 | 192 | 3 | 964 | 49 |
| Viewer | 1305 (1180 to 1350) | 383 | 300 | 5 | 567 | 27 |
| Review task, opens the viewer | 2207 (2070 to 2487) | 345 | 444 | 7 | 1350 | 37 |
| Evaluation | 1289 (728 to 2702) | 139 | 194 | 5 | 954 | 25 |

The document itself arrived after 20 to 30 ms.

## First opens after a pause

Home, 2 samples. Each began when Modal listed no container for the app and at least 350 s had passed since the last page. Containers were not stopped by hand.

| | Open 1, 15:38:45 | Open 2, 15:44:47 |
|---|---|---|
| Ready | 7.0 s | 6.4 s |
| `/api/me` asked, answered | 0.31 s, 5.99 s | 0.19 s, 5.10 s |
| Of that, the API's own code outside the database | 1.23 s | 1.56 s |
| Of that, database inside the request | 0.34 s | 0.55 s |
| Server start until the app was created | about 2.6 s | not read |
| First connection to the database, with its wake up | 1.29 s | not read |
| `/api/me/home` answered | 6.90 s | 6.33 s |

The server start in open 1 is what is left of Modal's own 5.52 s for the request after the parts its log names. The wake up of Neon cannot be told apart from the connection. When a second container started on an awake database, the same step took 0.21 s.

## Causes

1. **Where Modal puts the server.** All containers said `eu-west`, yet the median database time of `/api/me`, 5 statements, was 18 ms on one, 87 ms on another and 156 to 160 ms on two more. The time grows with the number of statements, so it is the distance to Frankfurt. The project overview, 27 statements, took 177 ms on the near one and 819 ms on a far one.
2. **An extra second on some requests.** 28 of 2,530 requests on the two far containers took about 1.1 s longer than usual, inside a statement. None of 2,191 on the other three did. A page sends 25 to 49 requests, so this makes some opens much slower. The cause was not found.
3. **FastAPI builds its routes at the first request.** Version 0.142 does this lazily, which is the 1.2 to 1.6 s of API code in a first open. On the Mac the first `/api/me` took 411 ms and the second 0.9 ms.
4. **Every page waited for `/api/me`** before it asked for its own data, one more round of 0.2 to 0.3 s.
5. **New database connections.** After a start, each of the first parallel requests opened its own, up to 0.23 s.

## What changed

- The routes are built before Modal takes its memory snapshot. The first `/api/me` on the Mac went from 411 to 1.1 ms. The prepared app holds no settings or secrets.
- The server opens 6 database connections while it checks its role. They stay within the pool of 16.
- Home, a project, a review task, a task slide and the evaluation ask for their data at the same time as for `/api/me`. If the person is signed out, only `/api/me` reports it, as before. No answer is kept between people, workspaces or page loads.
- The project overview reads its counts with 3 statements fewer (15 before, 12 after, on a small test project).

## The web change against the live server

Both builds were served from the Mac inside the browser, with the live v0.143.0 API and no browser cache. 4 opens each, in the order old, new, new, old. All values in ms.

| Page | Own data asked, old | New | Ready, old | Ready, new |
|---|---|---|---|---|
| Home | 221, 223, 348, 357 | 72, 75, 82, 82 | 426, 631, 746, 775 | 480, 497, 500, 596 |
| Project | 231, 364, 368, 369 | 76, 76, 77, 84 | 795, 1080, 1152, 1354 | 674, 879, 2126, 2128 |
| Review task, its objects | 509, 865, 893, 954 | 492, 632, 633, 813 | 1967, 1974, 2087, 2205 | 1756, 2235, 2791, 3302 |
| Evaluation | 218, 322, 329, 355 | 76, 78, 79, 80 | 757, 872, 1351, 1539 | 597, 1009, 1033, 1394 |

The data is asked for 0.15 to 0.3 s earlier on every page. Only Home was clearly ready sooner. The project and the task were not: both slow project opens and two of the task opens held a request with the extra second of cause 2. Four opens are too few to say more, so a gain on those pages is expected and not shown.

## Expected after the release, not measured

- The first open of Home should lose the 1.2 to 1.6 s of route building and most of the round after `/api/me`. That would be about 4 to 5 s instead of 6 to 7 s. The first starts after a release make a new snapshot and are slower.
- Warm opens should gain 0.1 to 0.3 s when no request hits the extra second.

Repeat with `python3 scripts/agent_session.py && pnpm --filter @parfocal/web exec node e2e/deployed-speed.ts --rounds 7`. For a first open, wait until `modal container list -e main` shows no `parfocal-api`, then add `--first home` in place of `--rounds 7`.

## What is left

- The server's place, which costs a little and waits in [decisions.md](../decisions.md).
- About 2.6 s of Modal's start and about 1 s of Neon's wake up. Only a server that never sleeps removes them, which the owner declined (decision 145, a warm API container).
- Each request pays 5 round trips before and after its own reads: 3 for the session check and 2 for its own transaction. The evaluation report reads 33 statements and the review objects 16.
- A page sends more parallel requests than the 6 Modal aims at for one container, so a second container starts during the first open.
- Thumbnails take 0.24 to 0.4 s and hold a database connection while they read from storage. The browser keeps them for an hour.
- The project page can still ask twice for its overview when the first answer is older than 2 s.

## After the release of v0.143.1

Measured by the lead on 2026-12-26 with the same script and 5 warm rounds, medians. The medians before are from v0.143.0.

| Page | Before, s | After, s |
|---|---|---|
| Home | 0.77 | 0.47 |
| Project | 1.32 | 0.72 |
| Viewer | 1.31 | 1.26 |
| Review task | 2.21 | 1.95 |
| Evaluation | 1.29 | 1.12 |

Which container answered was not compared, so a part of the difference can be its place. The first open after a pause was measured again on 2026-12-27, see the last section.

## A window left open kept the app awake

Found by the lead on 2026-12-27. Before a second try at the first open after a pause, the app was left alone for 40 minutes, and Home then opened in 1.5 s. That was no first open: the Neon compute had been awake since 2026-12-26 22:36 UTC. The API log shows one request every 150 s in that time, `GET /api/rooms/ROOM/access`, from a single open window that renewed its live connection.

The live connection now rests when a window is hidden for 5 minutes or untouched for 15 (`apps/web/src/presence/while-used.ts`), and connects again with fresh data at the first use. The check for maintenance, one request every 30 s in a visible window, rests with it since v0.146.3.

## First opens after a pause, measured again on v0.146.3

Home on 2026-12-27, 3 samples. Each began when Modal listed no container and at least 330 s more had passed. "Ready" is the first project link on the screen, read by a short script and not by `deployed-speed.ts`, so it compares only roughly with the 6.4 and 7.0 s above.

| | 02:52 UTC | 03:05 UTC | 03:17 UTC |
|---|---|---|---|
| Ready | 11.1 s | 5.1 s | 5.2 s |
| `/api/me` as the browser saw it | 10.5 s | 4.4 s | 4.2 s |
| `/api/me` as Modal logged it | 10.2 s | 4.28 s | 3.71 s |
| Of that, creating the web app | 0.02 s | 0.02 s | 0.01 s |
| Of that, the start with the wake up of Neon | 0.89 s | 1.27 s | 1.31 s |
| Of that, the request itself | 0.42 s | 0.36 s | 0.37 s |
| Left for Modal | about 8.9 s | about 2.6 s | about 2.0 s |
| Memory snapshot | made new | restored | restored |

The second and third opens of each round took 0.94 to 1.0 s.

- An ordinary first open takes about 5 s. The 1.2 to 1.6 s of route building are gone, as expected.
- A start that makes a new snapshot takes about 11 s. That was seen once, after a release. How many starts after a release do this was not measured.
- Only Home was opened first. The server's start is the same for every page, so the other pages should wait about as much longer than when warm. That is an estimate.
- What is left is Modal's start and the wake up of Neon. Only a server that never sleeps removes them, which the owner declined (decision 145, a warm API container).
