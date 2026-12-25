# 0457. Cloudflare serves the built files without the Worker

- Date: 2026-12-25
- Status: Accepted
- Deciders: Yurii Fedas (standing approval, ADR 0151, standing approval within $30 a month)
- Backlog: OPS-044 (the live app stays far below the daily request limit). Changes ADR 0156 (security headers in the edge Worker)

## Context

ADR 0156 lets the Worker run first for every request and counted on the paid plan. The account is on Workers Free, which allows 100,000 Worker requests a day. On 2026-12-24 it reached 93%. A first visit to the home page made 175 requests, 140 of them for files under `/assets/`, and the first slide after it another 102 such files. Past the limit Cloudflare answers with 429 and the app is down until 00:00 UTC.

## Options considered

| Option | For | Against |
|---|---|---|
| Workers Paid | No code change | $5 a month, and it needs the owner |
| Built files skip the Worker, with their headers in a `_headers` file | Free and without a limit, also when the daily limit is used up | The headers live in two places |
| Fewer and larger built files | Fewer requests | Slower first load, and still counted |

## Decision

- `run_worker_first` lists the page itself and the paths of the Worker: `["/", "/index.html", "/api/*", "/tiles/*", "/rt/*", "/rt-internal/*", "/models/*", "/data/*"]`. For every other path Cloudflare looks for a built file first and runs the Worker only when there is none, so a page keeps its fresh nonce. A new path of the Worker that could share its name with a built file has to be added.
- The exception list `["/*", "!/assets/*"]` from the Cloudflare example was tried and dropped. A path that is excluded never reaches the Worker, so a missing file came back as a 404 that the browser may keep for a year.
- `apps/web/public/_headers` gives every built file the same headers as the Worker, and `/assets/*` a year in the browser cache. A test in `apps/edge/test/wrangler-config.test.ts` fails when the two differ.
- `not_found_handling` is `none`. The Worker answers a missing built file with 404 and every other unknown path with the page. So a missing file can never be kept for a year as a page.

## Consequences

- About four fifths of the requests of a first visit no longer count.
- A new static header has to be added in both places, and the test says so.
