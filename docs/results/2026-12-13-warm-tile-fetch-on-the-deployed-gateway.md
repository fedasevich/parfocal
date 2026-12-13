# Result: warm tile fetch p95 through the deployed gateway is 30 to 48 ms from the Mac in Europe, under the 60 ms budget

- Date: 2026-12-13
- Backlog: TILES-002 (CDN in front of slide storage)
- Kind: baseline
- Commit: measured from the working tree on top of 3c78bd6c with `apps/edge/spike/tile-latency-deployed.ts`, against `https://app.parfocal.eu` on release v0.119.2, whose edge Worker already runs the Cache API layer of TILES-002
- Environment: the owner's MacBook on its home network in Europe, Node 26.14.0, one request at a time. Every response came from the Cloudflare AMS colo (`cf-ray`). ICMP ping to `app.parfocal.eu` averaged 15.1 ms over 10 packets. The repository has no EU hosted runner (every workflow runs on GitHub's `ubuntu-24.04`), so no runner arm. Another agent shared the Mac
- Data: two seeded slides of the dev workspace `cvut-biomedical`, an SVS (run 1) and a TIFF (run 2), read as the agent-walk test account through `/api/slides/{id}/tile-access`. `app.parfocal.eu` is a development environment ([ADR 0390](../adr/0390-app-parfocal-eu-is-a-development-environment.md), the deployed app is dev)

## Question

Does a warm tile fetch through the deployed Worker gateway meet the TILES-002 budget of p95 under 60 ms in the same region, over HTTP/1.1 and HTTP/2? The "before" is the [gateway spike](2026-11-02-tile-gateway-latency.md) of STACK-025 (object storage, CDN and signed access), from the same Mac to the same colo without a cache.

## Method

1. Signed in with `scripts/agent_session.py --out ~/.config/parfocal/tiles002-session.json`. The load service token of TEST-010 answered 401, so the session cookie was used.
2. `node apps/edge/spike/tile-latency-deployed.ts --session ~/.config/parfocal/tiles002-session.json --slide ID --raw OUT` fetches one capability token, reads the object size, then per protocol (HTTP/1.1 through `fetch`, HTTP/2 through one `node:http2` session):
   - floor: 40 range requests without a token, which the Worker refuses with 401 before any cache or bucket work, so they measure network plus Worker,
   - cold: 60 random 25,000 byte ranges never read before (a range the token marks as label or macro is refused with 403 and drawn again, not counted),
   - warm: the first 20 cold ranges read 5 more times each.
3. Every counted range answered 206 with 25,000 bytes. Outcome, R2 read and cache lookup come from the Worker's `Server-Timing`.

HTTP/3 was not measured. The zone advertises `h3` since 2026-11-18, but neither Node nor the Mac's curl has an HTTP/3 client.

## Results

Client wall time in milliseconds, from sending the request to having the whole body.

| Run | Protocol | Phase | n | p50 | p95 | Max | R2 p50 | Cache lookup p50 | Outcome |
|---|---|---|---|---|---|---|---|---|---|
| 1 SVS | HTTP/1.1 | floor | 40 | 29.2 | 63.2 | 70.9 | | | 401 |
| 1 SVS | HTTP/1.1 | cold | 60 | 97.8 | 130.8 | 239.2 | 55 | 7 | all miss |
| 1 SVS | HTTP/1.1 | warm | 100 | 39.2 | 47.5 | 51.5 | | 7 | all hit |
| 1 SVS | HTTP/2 | floor | 40 | 22.6 | 37.5 | 37.8 | | | 401 |
| 1 SVS | HTTP/2 | cold | 60 | 70.7 | 80.8 | 91.0 | 41 | 4 | all miss |
| 1 SVS | HTTP/2 | warm | 100 | 26.6 | 30.3 | 35.4 | | 4 | all hit |
| 2 TIFF | HTTP/1.1 | floor | 40 | 27.5 | 50.1 | 77.2 | | | 401 |
| 2 TIFF | HTTP/1.1 | cold | 60 | 164.9 | 427.4 | 634.2 | 109 | 5 | all miss |
| 2 TIFF | HTTP/1.1 | warm | 100 | 33.4 | 40.3 | 46.7 | | 5 | all hit |
| 2 TIFF | HTTP/2 | floor | 40 | 27.0 | 51.6 | 59.5 | | | 401 |
| 2 TIFF | HTTP/2 | cold | 60 | 153.8 | 297.1 | 782.7 | 98 | 6 | all miss |
| 2 TIFF | HTTP/2 | warm | 100 | 33.2 | 38.0 | 50.1 | | 5 | all hit |

Before and after, warm p95 from the same Mac to AMS:

| Measurement | Gateway | Cache | Protocol | Warm p95 |
|---|---|---|---|---|
| 2026-11-02 spike, SVS ranges | `workers.dev` spike Worker | none | HTTP/1.1 | 159.3 |
| 2026-11-02 spike, SVS ranges | `workers.dev` spike Worker | Cache API | HTTP/1.1 | 65.5 |
| This run, runs 1 and 2 | `app.parfocal.eu` | Cache API | HTTP/1.1 | 47.5 and 40.3 |
| This run, runs 1 and 2 | `app.parfocal.eu` | Cache API | HTTP/2 | 30.3 and 38.0 |

## Interpretation

- The budget is met. Warm p95 is 30 to 48 ms in all four arms, every warm read was a cache hit, and HTTP/2 is 2 to 17 ms faster at p95 than HTTP/1.1.
- A warm hit costs about one floor request plus 5 to 10 ms. The floor p50 of 23 to 29 ms is the network and Worker cost before any storage work, so the hit path leaves little to gain in the Worker.
- A cold read still pays the R2 read, 41 to 109 ms at the median, so cold p95 is 81 to 427 ms. Run 2 was slower in R2 than run 1, which this run does not explain. Cold reads are not part of the TILES-002 budget.
- "Same region" here means a client about 15 ms by ping from the AMS colo in Europe. A client further away adds its own round trip to every row.
- No Worker change, deploy, zone setting, cache rule or paid feature was needed. The layer was already live in the edge Worker.

## Follow-ups

- HTTP/3 latency is unmeasured until a client with HTTP/3 is available. TODO, not owed by TILES-002, whose requirement is HTTP/2 or HTTP/3.
- The load service token of TEST-010 (load test tooling) answers 401 on `/api/slides/{id}/tile-access`, likely since a reseed. TODO for whoever next runs the load workflow.
