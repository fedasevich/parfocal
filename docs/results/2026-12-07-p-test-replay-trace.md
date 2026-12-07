# Result: why the P-TEST study replay showed an unstyled page

- Date: 2026-12-07
- Backlog: PILOT-020 (a study replay shows what the participant saw, styled, for the whole session)
- Kind: spike
- Commit: 4a4f274a, the code deployed when P-TEST was recorded and viewed
- Environment: the stored trace in the Neon main branch, read only, and the Browser pane (Chrome) on app.parfocal.eu
- Data: the test participant P-TEST, no PHI

## Question

The replay of P-TEST showed black serif text on the dark stage with only the pointer moving. Was the trace missing frames, was the head event missing, did its stylesheet link point at a removed asset, or did the replay frame fail to load the stylesheet?

## Method

1. Read every `study_trace_parts` row of the latest P-TEST session in a read-only transaction, gunzipped each part and counted events by kind.
2. Fetched the recorded stylesheet URL and the live response headers of `https://app.parfocal.eu/study`.
3. On app.parfocal.eu, created two `srcdoc` frames holding the recorded stylesheet link and a `grid p-6 bg-surf-app text-fg` element, one with `sandbox=""` as the replay uses and one with `sandbox="allow-same-origin"`, and compared them.

## Results

| Measure | Value |
|---|---|
| Load events | 1, at 0 s, with an empty head |
| Head events | 1, at 0.25 s: the boot `<style>` and `<link rel="stylesheet" href="https://app.parfocal.eu/assets/index-CWQBTlng.css">` |
| Frame events | 317 in all, 151 in the first 440 s, the last task ended at 436 s |
| Task edges | 20, ten tasks started and ended |
| Frames by page | project page, viewer, upload page, queue and the study page between tasks, each task has frames |
| Recorded CSS asset | still served, HTTP 200, 230774 bytes |
| Live CSP | `style-src 'self' 'unsafe-inline'`, `base-uri 'none'`, `frame-src 'none'` |
| `sandbox=""` frame | unstyled, white, serif, no padding |
| `sandbox="allow-same-origin"` frame | styled, `display: grid`, IBM Plex Sans, 152 rules loaded |

The tab stayed open after the study and kept uploading an idle frame every minute, so the trace runs to 10397 s.

## Interpretation

The recording was complete and the asset still existed. The replay frame is a sandboxed `srcdoc` document, so it inherits the console page's content security policy while its own origin is opaque. `style-src 'self'` then matches nothing, the stylesheet link is blocked and only inline styles apply, which leaves every frame as unstyled text. The PILOT-010 fix in v0.85.0 made sure the head was sent, which it was, but a link in it can never load in that frame. The fix inlines the CSS text into the head event, sends a new head when the page's stylesheets change, and in the replay turns any recorded link into inline CSS from the console's own sheets, a same-origin fetch, or the console's CSS when the asset is gone, so old traces such as P-TEST also replay styled.

## Follow-ups

- TODO: replay a fresh deployed P-TEST session from start to end after the release.
