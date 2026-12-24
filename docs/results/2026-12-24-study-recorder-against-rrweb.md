# Result: our study recorder against rrweb

- Date: 2026-12-24
- Backlog: PILOT-098 (a clearer study replay), its first step
- Kind: spike
- Commit: 01a6d372 (release v0.126.4) with the harness in `apps/web/replay-bench`
- Environment: Apple M4 with 24 GB, headless Chrome 159.0.8154.113, WebGL through ANGLE Metal, viewport 1440 x 900 at pixel ratio 1 unless stated. Other agents used the machine during every run, with a load average between 7 and 13.
- Data: the fake-data build and its synthetic slide `tumor_044`, plus crops of the public slide `CMU-1-Small-Region.svs` for frame sizes. No participant recording was opened and no recording is committed.

## Question

Should the study replay keep the first-party recorder of [ADR 0376](../adr/0376-study-replay-is-a-first-party-recorder-without-a-library.md) (study replay is a first-party recorder without a library) or move to rrweb and rrweb-player? Above all, does either one capture the slide image, which WebGL draws?

## Method

1. Pinned `rrweb` and `rrweb-player` 2.4.1. The task names 2.4.2, which was published on 2026-12-23, hours before this run. pnpm holds such releases back, and 2.4.1 needs no exception to that rule.
2. One scripted session of about 21 s ran under each recorder: open the slide, zoom and pan three times, open the slide picker, type into its field, close it. Screenshots at four moments were compared with the replay at the same time stamp. A pixel differs when a channel is off by more than 24 of 255.
3. Recorder modes were ours, rrweb without canvas, rrweb with the canvas sampled at 1 and at 4 frames a second (WebP, quality 0.6), and rrweb recording WebGL commands. rrweb ran with `inlineImages: true` and its player with `pauseAnimation: false`.
4. Cost ran three times per mode in rotating order, with CPU time per process from the DevTools protocol. The command mode and the event count prove that the recorders were running.
5. Separate checks covered masking, a late start, the production content policy, a reload, a second window, player speeds, idle skipping and seeking.

Run it with `PARFOCAL_E2E_PORT=5196 pnpm --filter @parfocal/web bench:replay --workers=1 --trace off`. `REPLAY_TISSUE_DIR` names the folder of tissue crops, `REPLAY_SCALE=2` doubles the pixel ratio and `REPLAY_PAUSE_ANIMATION=1` restores the player's default.

## Results

### Slide image and page

Three runs per row, four moments per run. Values are the lowest and highest share of differing pixels.

| Recorder | Slide area | Page around it |
|---|---|---|
| Ours | 71.18 to 97.38%, no slide pixels | 2.72 to 2.90% |
| rrweb, no canvas | 70.00 to 97.24%, no slide pixels | 0.07 to 0.08%, once 2.72% |
| rrweb, canvas at 1 frame a second | 1.87 to 36.98% | 0.07%, once 2.72% |
| rrweb, canvas at 4 frames a second | 1.88 to 8.42% | 0.07% |
| rrweb, WebGL commands (one run, before the two settings of step 3) | 75.16 to 97.63%, no slide pixels | not comparable |

- The 2.72% is text drawn in the fallback font, plus empty thumbnails in ours. It is not missing page content. Our sandboxed replay frame showed it every time.
- The high values at 1 frame a second come from seeking too early, not from capture. When the player seeks right after it is created, it can show an older slide frame (36.86 and 36.98% in two of three runs). After a wait of 2 s, all 12 seeks were right (1.62 to 4.65%).
- With the player's default `pauseAnimation`, the open slide picker is missing from a paused replay (one run, 29.18 and 33.78% of the slide area).

### Size of the recording

| Recorder | Events | JSON | Gzipped, three runs |
|---|---|---|---|
| Ours | 116 to 118 | 1.10 to 1.18 MB | 144 to 153 KB |
| rrweb, no canvas | 558 to 569 | 0.99 MB | 125 to 126 KB |
| rrweb, canvas at 1 frame a second | 570 to 572 | 1.24 to 1.25 MB | 319 to 322 KB |
| rrweb, canvas at 4 frames a second | 594 to 598 | 1.66 to 1.71 MB | 615 to 654 KB |
| rrweb, WebGL commands, one run | 998 | 24.4 MB | 883 KB |

At pixel ratio 2, one run each, the canvas modes took 459 KB at 1 frame and 1004 KB at 4 frames a second.

The synthetic slide compresses better than tissue. One WebP frame of real tissue at the viewer's size took 42.9, 82.8, 105.8, 119.2 and 131.6 KB in five crops, and 232 and 352 KB in two crops at pixel ratio 2. The synthetic frames were 6.9 to 74.4 KB. A frame is stored only when the canvas changed.

### Cost while the participant works

Median of three runs with the range in brackets, as a share of one CPU core.

| Recorder | Main thread, active | Renderer process, active | Renderer process, idle | GPU process, active |
|---|---|---|---|---|
| None | 20.0% [18.2 to 20.7] | 30.9% [27.6 to 31.8] | 4.1% [3.6 to 4.2] | 10.3% [10.3 to 10.7] |
| Ours | 20.7% [20.6 to 20.8] | 31.5% [31.2 to 31.8] | 4.3% [4.2 to 4.6] | 10.8% [10.4 to 10.8] |
| rrweb, no canvas | 21.3% [19.1 to 21.4] | 32.4% [29.2 to 32.4] | 4.0% [1.4 to 4.3] | 10.8% [9.7 to 10.9] |
| rrweb, 1 frame a second | 19.5% [19.5 to 20.4] | 33.5% [32.8 to 34.5] | 8.4% [7.9 to 8.6] | 9.8% [9.8 to 10.1] |
| rrweb, 4 frames a second | 16.4% [16.1 to 16.5] | 40.1% [39.5 to 40.7] | 20.9% [20.8 to 21.2] | 9.2% [8.9 to 9.2] |

The 95th percentile frame gap was 16.7 ms in every mode. A full snapshot took 0.7 to 2.0 ms with ours and 3.1 to 14.3 ms with rrweb across its modes. Ours takes one at most every 2 s, rrweb one a minute.

### Privacy masking

Unique words were typed or planted in each kind of field.

| Word | Ours | rrweb with the matching mask settings |
|---|---|---|
| Typed in text, password, search, textarea and editable fields | masked | masked |
| Initial values and text of private and textbox elements, also when added later | masked | masked |
| `title` and `aria-label` of private, textbox and textarea elements | masked | **recorded** |
| Placeholder of an input, chosen select option, link query | recorded | recorded |

Slide frames are pictures, so no text mask applies to them. Anything drawn on the canvas is recorded.

### The three reasons of ADR 0376

| Reason | Finding |
|---|---|
| A dependency to audit | MIT. 14 packages added. The one advisory in the GitHub database, CVE-2025-45806 (script injection in rrweb-snapshot), is fixed since 2.0.0, and `pnpm audit` lists nothing for rrweb. Bundles are 59.6 KB gzipped for the recorder and 95.9 KB for the player, against 2.8 KB for our recorder. |
| A task in a second window | Started in the opener, rrweb records nothing of the popup. Started inside the popup and handed to the opener, it does. |
| Ad blockers match the name | EasyPrivacy blocks exact file names such as `/rrweb.js`, `/rrweb.min.js` and `/rrweb-record.min.js`. EasyList and the uBlock privacy list have no rrweb rule. A bundled chunk under a neutral name matches none of them. |

### Playback and edge cases

- rrweb-player ran at 1.00 to 1.01, 2.00, 3.99 to 4.06 and 7.97 to 8.00 times real speed at its four settings, three runs each.
- With a planted 60 s gap, 20 s of playing moved 75.0 s with idle skipping on and 20.0 s with it off.
- A seek call returned in 4.6 to 15.1 ms, five seeks. This is the call, not the finished picture.
- Two recordings joined across a reload replay correctly on both sides of it (0.07% page, 4.64% slide).
- Under the production content policy directives, with inline scripts allowed in place of the nonce, recording worked with no violation.
- Started after the slide is open, rrweb records an empty canvas. The live slide did not change on screen (0% of pixels).

## Interpretation

rrweb is better on the question that matters most. It shows the slide, and ours cannot. It also brings the speeds, idle skipping and seeking that this task asks for. It handles page changes as they happen, where ours takes a picture at most every 2 s. Two of the three old reasons fall away with ordinary set-up, and the first is a small audited cost.

One frame a second is the sensible start, because four add about 17 points of idle renderer CPU instead of 4, and double the size. If every second brought a new frame of the median tissue size, slide frames alone would reach about 6.3 MB a minute (60 x 105.8 KB, a calculation and not a measurement). An upload part is capped at 2 MiB, so parts must also be cut by size.

What rrweb does not record in this set-up:

- Slide movement between two samples. The camera log has it at four samples a second.
- Keys, the camera, task marks and dead clicks. They need our own events beside the recording.
- The slide, when recording starts after the viewer opened.
- A second window, unless the recorder also runs there.

## Follow-ups

- The ADR that replaces ADR 0376 is [rrweb records and replays study sessions](../adr/XXXX-rrweb-records-and-replays-study-sessions.md).
- TODO: a real ad blocker in a real browser. Only the filter lists were read.
- TODO: size and cost of a whole study session on a real tissue slide, and on a slower laptop.
- TODO: Safari and Firefox.
