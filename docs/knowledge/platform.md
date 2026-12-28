# Platform gotchas

Lessons about Cloudflare, Modal and Neon as used by [ADR 0003](../adr/0003-pilot-platform-architecture.md). Entries marked "unverified" come from vendor docs and must be confirmed in this codebase.

## Tenant context must use SET LOCAL behind the Neon pooler

Neon's pooled endpoint runs PgBouncer in transaction mode, so one server connection serves many clients between transactions. A session-level `SET app.tenant_id` leaks into another client's transaction. Always use `SET LOCAL` inside the transaction that runs the query. The isolation suite (IAM-004, TEST-003) must run through the pooled endpoint, not only against local Postgres. Source: ADR 0003.

## asyncpg prepared statements behind the pooler (unverified)

asyncpg caches prepared statements per connection, which used to break with PgBouncer in transaction mode. Newer PgBouncer versions support protocol-level prepared statements. Confirm the behaviour on Neon in the STACK-020 spike and set `statement_cache_size=0` if it fails. Source: ADR 0003.

## The 0.25 compute unit runs out of memory near 100 connections

On 2026-12-18 three web containers with pools of 40 behind the pooler opened about 100 server connections, and Postgres failed with `out of memory` and `could not fork new process for connection` for a minute. Per connection memory was about 2 MB and the data 29 MB, so the count was the cause, not the queries. The web function now holds at most 32 connections (`DATABASE_CONNECTION_BUDGET` in `workers/deploy`), and such errors answer 503 `database-busy`. Source: PILOT-091 log entry.

## The Modal region eu-west is near or far from Frankfurt by luck

Containers that all report `eu-west` had a median database time of 18, 87 or 156 ms for the same request, so compare two speed measurements only when the `container` field of the request log says they ran on the same container. `apps/web/e2e/deployed-speed.ts` measures the deployed pages without writing. Two traps it avoids: `page.route` switches the browser cache off, and Playwright's `locator.waitFor` soon polls only every 500 ms, so it checks readiness inside the page on every frame. Source: [PILOT-151 result](../results/2026-12-26-deployed-app-speed.md).

Since v0.150.3 the web function asks for a place near Frankfurt with `modal.experimental.localized`, and both containers looked at on 2026-12-28 were 11 to 13 ms away. Modal has no region in Germany, so a request still pays that for every statement. Source: [speed round result](../results/2026-12-28-speed-round.md).

## Neon computes scale to zero

An idle Neon compute suspends and the first query after that waits for it to start. Keep autosuspend off for production and accept it for previews. Source: ADR 0003.

## One R2 Infrequent Access operation costs $9

Infrequent Access has no free tier and Cloudflare rounds every line up to the next billing unit, so one Class A operation in a month bills as a million at $9.00, one Class B as a million at $0.90, and a 48-byte object as 1 GB-month for at least 30 days. A lifecycle move to Infrequent Access is a Class A operation. On 2026-11-25 the OPS-009 drill moved one 48-byte object and the November cycle grew by $9.01. So tiering saves money only on terabytes, and [ADR 0446](../adr/0446-r2-never-uses-infrequent-access.md) (R2 never uses Infrequent Access) bans it, enforced by conftest. Source: https://developers.cloudflare.com/r2/pricing/ and the account's Billable usage page.

## R2 presigned GET URLs bypass the CDN

Presigned URLs work only on `<account>.r2.cloudflarestorage.com`, not on a custom domain, so responses are never cached at the edge and cannot carry COOP, COEP or CORP headers. Use presigned URLs for uploads only and serve reads through the Worker gateway with the R2 binding. Source: https://developers.cloudflare.com/r2/api/s3/presigned-urls/ and ADR 0003.

## The Workers Cache API does not store partial responses

`cache.put` refuses 206 responses, so byte-range reads of a large SVS cannot be cached as-is. If caching is needed, store each range as a full response under a synthetic key built from object, offset and length, without the token. For an original the key also holds the signed size and, when the token carries one, the original's ETag, so a same-size rewrite misses, and a token whose ETag no longer matches R2 is served but never cached. The S3 ETag the API signs equals the binding's `etag`, multipart ones included ([result](../results/2026-11-16-r2-multipart-etag-matches-the-worker.md)). geotiff.js requests tile-aligned ranges, so keys repeat across users. The stored copy needs `public` in `Cache-Control`, because `cache.put` refuses responses that say not to cache. `RangeCache` in `apps/edge/src/tiles.ts` does this, and it works on `workers.dev` as well as on a custom domain. A hit takes about 10 ms inside the Worker against about 60 ms for an R2 read ([result](../results/2026-11-02-tile-gateway-latency.md)). Source: ADR 0003.

## What each region pin costs

Estimated on 2026-11-18 for OPS-020 (pin storage, database and Modal functions per region) from the multipliers above and base rates already in the repository. Not measured, and nothing is deployed by this change. The web function is the only narrow pin (`eu-west`, 1.75 times, plus `routing_region` `eu-west`). Everything else is the broad `eu` (1.15 times). An idle function costs nothing at any multiplier because every one scales to zero.

| Pin | Region | Multiplier | Extra cost over unpinned |
|---|---|---|---|
| Web function `web-eu` | `eu-west` | 1.75 | $0.075 on a $0.10 month of review hours, so about $0.18 in all |
| `ingest` and `events` | `eu` | 1.15 | 15 percent of a few minutes of CPU a day, under $0.05 a month |
| Three backfills | `eu` | 1.15 | Run by hand, about $0.01 a run |
| Parse sandbox | `eu` | 1.15 | 15 percent of a 2 GiB sandbox for seconds per slide, under $0.01 a slide |
| GPU pools, all six | none since ADR 0407 (GPU pools run in any region until real patient data arrives), `eu` again when `PARFOCAL_GPU_REGION=eu` | 1 unpinned, 1.15 pinned | [ADR 0440](../adr/0440-gpu-pools-take-any-card-big-enough.md) (GPU pools take any card big enough for their model) gives each pool every card big enough, cheapest first, from T4 $0.59 to H100 $3.95 an hour. Each pool stays under $5 an hour at its container cap, and all six on their dearest card at once would be $20.25 an hour at base prices, which only the $30 a month Modal limit bounds |
| Neon `still-field-25034761` | Frankfurt | none | $0, free plan |
| R2 `parfocal-dev-eu` | EU jurisdiction | none | $0, same $0.015 per GB |

A 2 tile run waited 18 minutes for an L4 on 2026-11-23, and another waited 29.6 minutes for an L4 on 2026-11-24, which is why the GPU pools now take any card in any region until the first real slides with personal data arrive. The US counterparts are not built because no US tenant exists.

## The Workers free plan runs out on tile traffic

The free plan allows 100,000 requests a day, and one pan can fetch hundreds of tiles through the gateway. ADR 0003 asked for Workers Paid, but the account is on Workers Free. On 2026-12-24 it reached 93%, because the Worker also ran for each built file. Since [ADR 0457](../adr/0457-cloudflare-serves-the-built-files-without-the-worker.md) (Cloudflare serves the built files without the Worker) those files do not count. Past the limit the app answers 429 until 00:00 UTC, and nothing is billed. Every automatic visit starts with an empty cache, so keep checks of the live app few.

## Free plan limits that bite

Resend's free plan allows 100 emails a day and sending pauses at the limit. Only production sends ([ADR 0005](../adr/0005-external-sends-only-in-production.md)), so that cap is the pilot's real email budget. Neon's free plan gives 100 CU-hours per project a month, which does not cover a compute that never suspends, so production on the free plan scale-to-zeroes and the first query after 5 idle minutes waits for a cold start. Modal Starter limits crons and web endpoints, which may stop every pull request from getting its own Modal environment. Source: [ADR 0004](../adr/0004-cloud-dev-resources.md).

## Modal region pinning costs 1.15 to 1.75 times

Modal's pricing page, read on 2026-11-02, lists region selection on every plan, Starter included, at 1.15 times base prices for a broad region such as `eu` and 1.75 times for a narrow one such as `eu-west`. Earlier notes said it needed the Team plan ($250 a month) at 1.5 times. Without `region=` Modal chooses where containers run, so latency from the API to Neon must be measured, not assumed. Source: https://modal.com/pricing, https://modal.com/docs/guide/region-selection and [ADR 0147](../adr/0147-cloud-provider-regions-and-pilot-cost.md) (cloud provider, regions and pilot cost).

## The cloud is open again, at the lowest possible cost

From 2026-10-08 to 2026-10-31 all work stayed local while the owner fixed the cloud side. On 2026-10-31 the owner opened Modal, Neon and the Zitadel credentials for CI again. This unblocks STACK-019 (the web framework, which needs Modal cold-start times), STACK-020 (database hosting, which needs the Neon region measurement) and IAM-001 (login provider setup from code). The owner pays for all of it and asked that it cost as little as possible and that agents be extra careful. The rules are in `AGENTS.md` under "Real infrastructure and production" and in [ADR 0115](../adr/0115-production-access-and-spend-caps.md).

## Spend caps and alerts on every service

The whole project runs on $30 a month, the compute Modal includes ([ADR 0151](../adr/0151-standing-approval-for-production-within-30-dollars.md)). Check spend before any run that costs money and pick the cheapest way.

Production is the only cloud environment until the first real user ([ADR 0293](../adr/0293-production-only-until-the-first-real-user.md), production only until the first real user). Until then the deployed app keeps its slides in the bucket `parfocal-dev-eu` in the R2 `eu` jurisdiction (from 2026-11-17, OPS-032, slides in an EU jurisdiction bucket), and since OPS-037 the same bucket also serves local development, previews and the fixture slides, while the old US bucket `parfocal-dev` is read by nothing and waits for the owner's delete, the empty bucket `parfocal-prod` is unused and `parfocal-staging` was deleted on 2026-11-13, and production may be reset and reseeded without a question while it holds only the owner's test data.


Checked in each dashboard on 2026-10-31. A hard cap means the provider stops the work itself. An alert only sends an email and spending goes on.

| Service | Plan | Card on file | What protects the owner | Spend this cycle |
|---|---|---|---|---|
| Modal | Starter, $30 of compute included a month | Yes | Hard cap. Usage limit $30 and spend limit $0, so workloads stop when the free credits are used. Volume storage is not capped, so never keep a volume | $0.00 |
| Cloudflare R2 | R2 Paid, pay as you go past the free tier (10 GB storage, 1 million writes and 10 million reads a month) | Yes | Alert only. Cloudflare has no hard cap. The account budget alert "Default budget alert (auto-created)" emails at $1, lowered from $10 on 2026-10-31 | About $0.27 a month from 2026-11-16: 28.2 GB of public test slides under `parfocal-dev/fixtures/` (26.1 GB since 2026-11-02, 2.1 GB of `tumor-eval` added by INGEST-029, the shared test slides bucket), 18.2 GB past the free 10 GB at $0.015 per GB, which the owner accepted. MLEVAL-007 (browser parity tests) added 0.39 GB under `fixtures/sam-parity/` on 2026-11-18 (decision 107), about $0.006 a month more. Reads stay free. The read-only account token `parfocal-fixtures-read` for them is free and declared in `infra/tofu/dev/fixtures.tf`, created 2026-11-16 and a GitHub repository secret since 2026-11-18. Since 2026-11-20 (OPS-037) every reader uses `parfocal-dev-eu` instead, and the owner's delete of `parfocal-dev` frees its 38.1 GB, about $0.57 a month |
| Cloudflare R2, bucket `parfocal-dev-eu` | Same R2 Paid account, bucket in the `eu` jurisdiction from 2026-11-17 (OPS-032, slides in an EU jurisdiction bucket), endpoint `https://<account>.eu.r2.cloudflarestorage.com`, app key `parfocal-app-eu-2` scoped to this bucket only | Yes | Same $1 account budget alert. Declared in `infra/tofu/modules/environment/eu.tf` and `infra/tofu/dev/app-key.tf` | About $0.43 a month more while it and `parfocal-dev` both hold the 28.9 GB copy. On 2026-11-20 OPS-037 copied the 2,297 objects (0.50 GB) of `fixtures/` it lacked, so it holds about 39.6 GB, about $0.44 a month once the old bucket is gone. The read-only token `parfocal-fixtures-read-eu` in `infra/tofu/dev/fixtures.tf` serves CI and `pnpm fixtures` |
| Cloudflare Workers | Workers Free | Yes | Hard cap by plan. Requests past the daily free limit fail instead of billing | $0.00 |
| Cloudflare zone `parfocal.eu` | Free | Yes | Capped by plan | $0.00 |
| Neon | Free (`free_v3`), billed through the Vercel Marketplace | No | Hard cap by plan: 1 GB storage and 100 CU-hours per project a month, then the compute stops | $0.00 |
| Vercel team "fedasevich's projects" | Hobby | No | Capped by plan, and no card means nothing can be charged | $0.00 |
| Zitadel Cloud | Free, team still named "pathocal" | No, checked 2026-11-13 | Hard cap by plan: 100 daily active users, 3 identity providers and one instance, and no card means nothing can be charged. At most about 4 daily active users since October | $0.00 |
| GitHub `fedasevich` | GitHub Pro through education benefits, $0 a month | Not checked | Budgets of $0 that block usage for Actions, Packages, Codespaces and Git LFS, a $5 budget for AI credits, and included usage alerts on. The public repository's Actions minutes are free | $13.66 used, all covered by included usage |
| Resend | Free, created 2026-11-13 | No | Hard cap by plan: 100 emails a day and 3,000 a month, then sending pauses. Sends from `no-reply@mail.parfocal.eu` (region eu-west-1, DNS records in the Cloudflare zone) as the Zitadel SMTP provider. Receiving is on for `mail.parfocal.eu` (MX `receive-euw1.forge.rmta.net` in the zone) with the test inbox `agent-test@mail.parfocal.eu` for delivery checks | $0.00 |
| Domain `parfocal.eu` at Endora | Yearly renewal | Not checked | A known yearly cost, nothing to alert. TODO: write down the renewal date and price | |

Sentry, PostHog and Grafana have no accounts yet. Set a cap or an alert at the lowest amount on the day each is created and add a row here.

Budgets per environment and the cost dashboard live in `workers/deploy/src/parfocal_deploy/costs.py` ([ADR 0341](../adr/0341-old-tenant-objects-tier-to-infrequent-access-and-budgets-live-in-a-cost-report.md), old tenant objects tier and budgets live in a cost report). `pnpm --filter @parfocal/deploy costs --out <file>` needs a Modal login, `R2_ACCOUNT_ID` and a `CLOUDFLARE_API_TOKEN` that can read account analytics, prints spend against budget for production, dev and the drill environment, and exits 1 when a line is over. Every bucket stays Standard, see the Infrequent Access lesson above.

`pnpm --filter @parfocal/deploy requests` prints the Worker requests of the last seven days against the 100,000 a day that Workers Free allows, and exits 1 from 80% of today's limit. It reads `.env` in the root and needs no Modal login. The day is counted in UTC. On 2026-12-24 it was 144,263 and no request was refused, but do not count on that. Most came from agents that checked the live app, so test on the fake API first and run this command before a long live walk.

Applied on 2026-11-18 (OPS-009) to `parfocal-dev` and `parfocal-prod` with a targeted additive `tofu apply` (1 added, 1 changed, 0 destroyed each): the bucket lock `keep-tenant-objects` on `t/` (7 days) and the rule `tier-old-tenant-objects` next to `abort-incomplete-uploads`. The tiering rule was removed from `parfocal-dev-eu` and `parfocal-prod` on 2026-11-26 by ADR 0446 (R2 never uses Infrequent Access). Read back with `GET /accounts/<id>/r2/buckets/<bucket>/lifecycle` and a following plan showing no changes. No rule expires or deletes anything, and the static policy forbids one, so there is no expiry drill. The module defines no temporary prefix to expire, because previews are removed by their close job. The first live cost report failed on 2026-11-18 because the Cloudflare token has no account analytics read permission, which is listed in `docs/decisions.md`. To see storage meanwhile use Cloudflare, Manage account, Billing, Billable usage.

## What one preview costs a month

Estimated on 2026-11-16 for OPS-003 (environments) from rates already in the repository, not measured. A preview is a Worker, a Modal environment `pr-<n>`, a Neon branch and objects under `previews/pr-<n>/` in `parfocal-dev-eu` since OPS-037 ([ADR 0348](../adr/0348-a-modal-environment-and-a-tenant-key-prefix-per-preview.md), a Modal environment and a tenant key prefix per preview).

| Part | Assumption | Per month |
|---|---|---|
| Modal web container | 0.125 core and 0.5 GiB at $0.0000131 per core-second and $0.00000222 per GiB-second ([ADR 0147](../adr/0147-cloud-provider-regions-and-pilot-cost.md), cloud provider, regions and pilot cost), about $0.01 per warm hour, 10 warm hours of review | $0.10 |
| Modal image builds and ingest | One build per push and a few slide uploads. TODO: measure on the first real preview | TODO, assumed under $0.20 |
| Neon | Free plan, its own 100 CU-hours when the preview project is separate | $0.00 |
| Cloudflare Workers | Workers Free. Previews share the account's 100,000 requests a day with production, so a tile-heavy preview can use up production's day | $0.00 |
| R2 | Under 1 GB of uploads at $0.015 per GB, removed at close | under $0.02 |

One preview costs about $0.10 to $0.30 a month, and the cap of 5 at once about $1.50, which is the `preview` budget in `costs.py`. Since 2026-11-22 the owner lets Modal use its whole $30 credit, so the Modal budgets add up to exactly $30 (production $23.50) and R2, billed apart from the credit, keeps its own budgets outside that sum. A busy preview month leaves no room in the Modal credit. Modal stops at its hard cap instead of billing, which would stop production too.

Previews stay off until the owner creates the GitHub environment `preview` and sets the repository variable `PREVIEWS` to `true`. The environment holds the secrets `CLOUDFLARE_API_TOKEN`, `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`, `MODAL_PROXY_TOKEN_ID`, `MODAL_PROXY_TOKEN_SECRET`, `NEON_API_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `PREVIEW_ZITADEL_CLIENT_SECRET` and `PREVIEW_ZITADEL_LOGIN_TOKEN`, and the variables `CLOUDFLARE_ACCOUNT_ID`, `WORKERS_SUBDOMAIN`, `PREVIEW_NEON_PROJECT_ID`, `PREVIEW_ZITADEL_ISSUER`, `PREVIEW_ZITADEL_CLIENT_ID` and optionally `PREVIEW_NEON_PARENT`. TODO: the preview Neon project and the development-mode Zitadel app `parfocal-api-preview` of ADR 0050 do not exist yet.

How to check spend quickly: Modal at `modal.com/settings/fedasevich/usage`, Cloudflare at Manage account, Billing, Billable usage, Neon through the Vercel MCP tool `list_integration_configurations` (its `billingData`), Vercel at the team's Settings, Billing, and GitHub at Settings, Billing and licensing.

## Modal stops deploys at the workspace spend limit

On 2026-10-08 `modal deploy -e dev` failed with "Workspace … has exceeded its spend limit" before building anything. Deploys and runs in every environment stop until the owner raises the limit or the billing period resets, so CI deploys to Modal would fail the same way. Source: STACK-019 log entry.

Since 2026-10-31 the spend limit is $0 on purpose, so compute stops when the $30 of free credits is used. See the table above.

## The API runs at one Modal address that only the Worker can reach

Since OPS-031 (move the API and database to the EU) the API is the Modal function `web-eu` of the app `parfocal-api` in environment `main`, at `https://fedasevich--parfocal-api-web-eu.eu-west.modal.run`. The function sets `requires_proxy_auth`, so Modal answers 401 to any request without a valid workspace proxy auth token in the `Modal-Key` and `Modal-Secret` headers, before a container starts. The Cloudflare Worker at `app.parfocal.eu` holds the token as the secrets `MODAL_PROXY_TOKEN_ID` and `MODAL_PROXY_TOKEN_SECRET`, adds it to `/api` requests and drops any copy a client sends. So the Worker's login and upload limits and its bot check cannot be skipped by calling the Modal address. Checked from outside on 2026-11-17 with `apps/edge/test/deployed-api-origin.test.ts`: the Modal address answered 401 without a token and with a forged one, and `app.parfocal.eu/api/health` answered 200. The exact steps are in [deploy.md](deploy.md).

## Modal replies over 2 MB cost about 1 s more

A warm Modal call returning 1.9 MB took a median 0.35 to 0.39 s from a home connection in Europe, and one returning 2.2 MB took 1.33 s, with the empty call at 0.24 s. Keep interactive replies under 2 MB, or write large ones to R2 and return a key. A T4 GPU function cold-starts in 12 to 16 s, with one sample at 40 s, and `modal billing report --for today` reads spend from the CLI. Source: [the GPU serving spike](../results/2026-11-02-gpu-serving-spike.md).

## Built files skip the Worker and take their headers from `_headers`

A per-request CSP nonce needs the Worker to rewrite `index.html`, and module worker scripts need COEP on their own response to run cross-origin isolated. `apps/edge/wrangler.jsonc` lists the paths where the Worker runs first, and `withSecurityHeaders` in `apps/edge/src/security-headers.ts` wraps each of its responses. Built files come straight from Cloudflare with the headers of `apps/web/public/_headers`, and a test keeps both lists the same. Never exclude a path with a `!` pattern: an excluded path does not reach the Worker, so a missing file gets the headers of `_headers`, here a 404 kept for a year ([ADR 0457](../adr/0457-cloudflare-serves-the-built-files-without-the-worker.md), Cloudflare serves the built files without the Worker).

Vite writes the placeholder `PARFOCAL_CSP_NONCE` into the built HTML and the Worker swaps in a fresh nonce and sends the document with `Cache-Control: no-store`. Each environment must set the Worker var `UPLOAD_ORIGIN` to the R2 S3 endpoint origin (`https://<account>.r2.cloudflarestorage.com`, or `https://<account>.eu.r2.cloudflarestorage.com` for a bucket in the `eu` jurisdiction, which `deploy.py` picks from the environment's `storage_jurisdiction`), otherwise `connect-src` blocks presigned part uploads. Run `PARFOCAL_HEADERS_URL=<url> node --test apps/edge/test/deployed-headers.test.ts` after a deploy. Source: SEC-011 and [result](../results/2026-11-02-security-headers-local-check.md).

## The Worker limits login, upload writes and tiles per client address

`apps/edge/src/rate-limits.ts` runs before routing and counts `/api/auth/login` and `/api/auth/callback`, the password, sign-up, reset and passkey sign-in routes (add a new one to `SIGN_IN_PATHS`), upload writes under `/api/uploads` and `/tiles/` against the free rate limiting bindings `LOGIN_LIMIT` (10 a minute), `SIGN_IN_LIMIT` (40 a minute, so a class behind one address can sign in together, while the API allows 10 tries a minute per email), `UPLOAD_LIMIT` (120 a minute) and `TILE_LIMIT` (1,000 per 10 s) in `apps/edge/wrangler.jsonc`, keyed by `CF-Connecting-IP`. Room joins under `/rt/` count against `ROOM_LIMIT` (300 a minute) and the API's calls under `/rt-internal/` against `ROOM_INTERNAL_LIMIT` (3,000 a minute). A room also refuses the ninth socket of one person with the 429 `room-full` problem, and an internal call is refused before its body is read when its signature header is missing or malformed, and with 413 `publish-too-large` past 64 KiB. The binding is approximate per location, and on production 30 logins in 23 s from one address passed it, so login is also counted strictly by the `LoginCounter` Durable Object (`LOGIN_COUNTER`, a sliding 60 s window of 10, storage deleted by an alarm a minute after the last login, [a Durable Object counts logins per address strictly](../adr/0360-a-durable-object-counts-logins-per-address-strictly.md)). A production burst on 2026-11-17 got the 429 at login 11 and sign-in again after 64 s ([result](../results/2026-11-17-edge-login-limit-production-burst.md)). TODO: tune the limits from pilot traffic. A refused request gets the 429 `rate-limited` problem with `Retry-After`, the same contract as the API (ADR 0088, rate limits in Postgres and at the edge). Setting the Worker secret `TURNSTILE_SECRET_KEY` makes login require a Turnstile token in the `CF-Turnstile-Response` header or the `turnstile` query, so keep it unset until the web app renders the widget. The path is normalised before it is matched (ASCII percent escapes decoded once, repeated slashes collapsed, the trailing slash dropped, lowercased), so `/api/auth/login/` or `/api/auth/%6Cogin` is counted and bot-checked like the plain path, while routing and forwarding keep the raw path. A limited path whose binding is missing answers the 503 `limit-not-configured` problem, so a Worker config that forgets `ratelimits` fails closed. Only `LOCAL_RUN` set to `true` lets such a request through, which the unit tests use. `apps/edge/test/wrangler-config.test.ts` fails when a Worker block lacks a binding the code counts or when the config names `LOCAL_RUN`. Never set `LOCAL_RUN` or `TRUST_TEST_CLIENT_ADDRESS` in a deployed environment, because the first switches the limits off when a binding is missing and the second lets a client choose its own address. Run `PARFOCAL_RATE_LIMIT_URL=<url> node --test apps/edge/test/deployed-rate-limits.test.ts` after a deploy, from a machine with both IPv4 and IPv6. Source: SEC-027 and [result](../results/2026-11-03-edge-rate-limits-local-check.md).

## Old Modal containers can keep serving after a deploy

On 2026-11-13 the deploy of v0.2.0 finished, but four `parfocal-api` containers started during the deploy kept answering with the previous code for at least ten minutes, because steady traffic from an open tab kept them warm. New routes returned 404 with `"route": "unmatched"` in the request log. `modal container list -e main` shows them and `modal container stop -y <id>` replaced them with current ones. The command takes no `-e`, and since SEC-031 (hard stops for destructive agent actions) only the owner can run it, so give it to them. After a deploy that adds routes, check one new route and stop leftover containers if it 404s. Source: IAM-027 log entry.

## The event sweep wakes on an event and costs about $0.10 a month in Modal

The function `events` in `workers/deploy/src/parfocal_deploy/modal_app.py` runs `python -m parfocal_api.event_delivery` with one container at most and no warm container ([ADR 0382](../adr/0382-events-out-lease-their-own-outbox-rows-and-name-four-events.md), events out lease their own outbox rows). Estimated on 2026-11-17, not measured. When the API emits an event for a live target it spawns `events` with `--linger-minutes 5`, at most once every 4 minutes per web container, and a failed spawn is logged and never fails the request. That run waits 10 seconds for the caller's commit, delivers, and keeps polling every 30 seconds until no event is due within the next 5 minutes, which covers the 1 and 5 minute retries. Since 2026-12-20 one `modal.Period(minutes=360)` run every 6 hours covers the later retries, sends due emails and reminders, sweeps caches, backs up the study and spawns `ingest` to drain what a failed spawn left. The owner chose this to keep Neon asleep: the two hourly runs and the 35 minute linger kept it awake about 96 of 153 hours from 1 to 20 December.

Modal uses the web container's 0.125 core and 0.5 GiB, which is $0.00000275 per second. The hourly runs are 730 a month of about 10 seconds, so $0.02. A spawned run that delivers at once lasts about 30 seconds, and 24 of them a day are 21,600 seconds a month, so $0.06. A run that waits for retries lasts about 31 minutes, so if every wake does that it costs about $4.20, which is the ceiling. Modal Starter counts the schedule as one of the five allowed crons.

Since 2026-12-20 the production compute autoscales from 0.25 to 1 CU while busy and still suspends after 5 idle minutes. From 1 to 20 December it was awake about 153 hours and used about 39 CU-hours. Neon suspends after 5 idle minutes, so a short wake keeps the 0.25 CU compute awake for about 6 minutes. 24 short wakes a day and 24 hourly runs use about 34 CU-hours a month of the 100 on the free plan. If every wake waits for retries, each keeps it awake about 36 minutes and the total passes the plan. TODO: measure Neon CU-hours after the first deployed week.

## A queued job starts the ingest worker, about $0.35 a month in Modal

OPS-029 (a queued job starts a worker in the deployed app) made `parfocal_common.jobs.enqueue` call a job waker. In the deployed web container it spawns the `ingest` function when the job kind is one `ingest` drains, at most once every 15 seconds per container, which is under the worker's 30 second idle exit, so a job queued inside the gap is still picked up by the live run. A failed spawn is logged and never fails the request. Since 2026-12-20 `ingest` has no schedule of its own. The 6 hourly `events` run spawns it, and wakes the GPU pools that have waiting runs, to drain anything a failed spawn left, so the app uses one of the five crons Modal Starter allows. Model runs, tumor maps and retention do not spawn it.

Estimated on 2026-11-17 from one measured run. `ingest` asks for 0.125 core and 2 GiB, which is $0.0000061 per second. A run by hand that drained one review order job took 40 seconds from call to return, cold start and the 30 second idle exit included. The hourly runs are 730 a month of about 40 seconds, so $0.18, and 20 spawned runs a day add about $0.15. The hourly run starts its own Neon wake when it does not fall inside the events run's, which in the worst case adds 730 wakes of about 6 minutes at 0.25 CU, about 18 CU-hours a month on top of the estimate above. The guided review polls every 3 seconds while a slide's order is not ready and shows "Preparing this slide" with an indeterminate loader, not a progress figure.

An event that happens while a target is paused is stored as `failed` with no attempts, so the delivery log shows it and `replayEvent` sends it and un-pauses the target.
