# Real Mac trackpad recordings against the wheel detection

- Date: 2026-12-24
- Backlog: VIEW-021 (wheel, trackpad and pinch handling), DEV-013 (two-finger click and Safari pinch)
- Environment: the owner's Mac trackpad, Safari 27.0 and Chrome 159 on macOS, recorded at `/spikes/input-traces`

## Question

Does the viewer read a real Mac trackpad as a trackpad, so a two-finger scroll pans and a pinch zooms?

## Method

The owner recorded the ten trackpad gestures once per browser. Each gesture was replayed from a fresh interpreter in `auto` mode by `packages/viewer-engine/test/input/trace-replay.test.ts`, before and after the fix.

## Results

Scroll events that panned, out of all in the gesture. The rest zoomed. The slow Chrome scrolls are left out because they passed the old 80% check and were not counted.

| Gesture | Before | After |
|---|---|---|
| Safari, scroll down slowly | 116 of 198 | 198 of 198 |
| Safari, flick down | 51 of 203 | 203 of 203 |
| Safari, scroll up slowly | 154 of 244 | 244 of 244 |
| Chrome, flick down | 54 of 201 | 201 of 201 |

The sideways scroll zoomed in part in both browsers before the fix and only pans after it.

Among 305 single-axis steps of 50 px or more, the longest run of matching steps was two (matching means equal or a whole multiple).

A two-finger click fired `pointerdown` with button 2 and no Ctrl in both browsers. Safari sent every pinch as gesture events and no wheel events. Chrome sent every pinch as Ctrl wheel events.

## Interpretation

The old rule took any two whole steps of 50 px or more as a mouse, and a fast glide is made of them. The new rule needs three in a row that match. The synthetic traces missed this because their deltas were modelled, not measured. One person and one trackpad were recorded, so other hands may differ.

## Follow-ups

- The recordings hold some extra input: a scroll with Cmd held after the Chrome two-finger clicks, plain clicks after the first Safari one, and a press still held at the end. They are kept as recorded.
- A mouse and a Windows precision touchpad were recorded later the same day ([result](2026-12-24-windows-mouse-and-touchpad-recordings.md)).
