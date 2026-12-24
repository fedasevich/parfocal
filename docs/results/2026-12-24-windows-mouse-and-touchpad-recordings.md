# Real Windows mouse and touchpad recordings against the wheel detection

- Date: 2026-12-24
- Backlog: VIEW-021 (wheel, trackpad and pinch handling), DEV-013 (two-finger click and Safari pinch)
- Environment: the owner's Windows laptop, Chrome 159, device pixel ratio 1.5, a Logitech Superlight mouse and the built-in precision touchpad, recorded at `/spikes/input-traces`

## Question

Does the viewer tell a real Windows mouse from a real Windows touchpad, so a notch zooms and a two-finger scroll pans?

## Method

Each gesture was replayed from a fresh interpreter in `auto` mode, before and after the fix, by `packages/viewer-engine/test/input/trace-replay.test.ts`. The "before" counts come from another session's replay of the same files.

## Results

| Gesture | Zoomed before | Zoomed after |
|---|---|---|
| Touchpad, scroll down slowly | 56 of 143 events, 1.43 octaves out | 0 |
| Touchpad, flick down | 16 of 414 events, 1.54 octaves out | 0 |
| Touchpad, scroll up and sideways | 0 | 0 |
| Mouse, scroll down and up | every event, as it should | every event |

- A mouse notch is a whole step of 100 px, and fast spins merge into multiples of it.
- The slow touchpad scroll starts with 4, 4, 4, 5, 6 and the flick with 31, 37, 41, 45, all whole and on one axis.
- Every touchpad pinch arrives as Ctrl wheel events with fractional steps and zooms the right way.
- A two-finger click fires `pointerdown` with button 2 and no Ctrl.

## Interpretation

A fresh page assumes a mouse, and the old rule waited for a step under 4 px before it changed its mind. A whole step under 50 px now counts as a trackpad from the first event. The Mac recordings still give the same result.

A mouse wheel that sends whole steps under 50 px would now pan. That can happen with a high-resolution wheel or a browser zoomed far in, and neither was recorded.

## Follow-ups

- The recordings hold some extra input, such as wheel events with no movement and a press still held at the end. They are kept as recorded. Only the touchpad's label was corrected, because it carried the mouse's name.
