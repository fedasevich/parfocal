# Result: a hidden tab with a real context loss completes the view 0.54 to 0.87 s after the tab returns, on the M4 GPU in headed Chrome

- Date: 2026-12-23
- Backlog: VIEW-052 (hidden tab check in headed Chrome)
- Kind: measurement
- Commit: 5217e26b with the spec fix below on top
- Environment: the owner's MacBook (Apple M4), headed Google Chrome 159.0.8154.113 with a fresh profile, driven over CDP. Renderer `ANGLE (Apple, ANGLE Metal Renderer: Apple M4)`. Window 1280 by 800, slide and page served on localhost through the `slow` proxy of the spec, `@parfocal/latency-proxy`
- Data: `CMU-1.svs` at 10x on the tissue centre, six decode workers. No PHI

## Question

When a tab is hidden by a real tab switch in the middle of a load, and its WebGL context is lost and restored while hidden, is the view complete within 1 s of the tab returning?

## Method

`PARFOCAL_E2E_PORT=5210 pnpm --filter @parfocal/viewer-engine test:hidden-tab-hardware`, three times. The spec hides the tab after 3 reads by opening another tab, loses the context with `WEBGL_lose_context`, restores it, returns to the tab and measures from `visibilitychange` to the complete view.

The first three runs failed before the return, because `getExtension` answers null on a lost context, so the spec could not restore it. The spec now keeps the extension it got before the loss.

## Results

| Run | Reads at hide | Reads before return | Context lost and restored | Complete after return (ms) | Errors |
|---|---:|---:|---|---:|---|
| 1 | 3 | 25 | yes, 1 and 1 events | 865.4 | none |
| 2 | 3 | 25 | yes, 1 and 1 events | 650.3 | none |
| 3 | 3 | 25 | yes, 1 and 1 events | 544.6 | none |

The emulated runs of 2026-10-25 ([idle and hidden tab](2026-10-25-idle-and-hidden-tab.md), at 100 ms RTT) took 66 to 128 ms after 3 reads with frames held, without a context loss, and 609 to 738 ms when hidden before the first read.

## Interpretation

All three runs meet the 1 s budget, the slowest with 135 ms to spare. The reads go on while the tab is hidden (3 to 25), as ADR 0109 (idle means zero frames and hidden tabs keep loading) wants. The extra time over the emulated runs may come from the restored context uploading its tiles again, which was not measured apart.
