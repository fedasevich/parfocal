# 0454. rrweb records and replays study sessions

- Date: 2026-12-24
- Status: Accepted
- Deciders: Yurii Fedas
- Backlog: PILOT-098 (a clearer study replay). Replaces [ADR 0376](0376-study-replay-is-a-first-party-recorder-without-a-library.md) (study replay is a first-party recorder without a library). [ADR 0438](0438-study-sessions-and-traces-upload-to-the-api.md) (study sessions and traces upload to the API) stays.

## Context

The owner finds the study replay unclear and expects a prebuilt library to do better. ADR 0376 rejected one because of the dependency to audit, tasks that run in a second window and ad blockers that match script names. [The comparison](../results/2026-12-24-study-recorder-against-rrweb.md) ran the same session under both recorders and tested those reasons.

## Options considered

- Keep our recorder. It is 2.8 KB and masks labels as well as text, but it holds no slide pixels, takes a page picture at most every 2 s, and we would have to build speeds, idle skipping and seeking ourselves.
- rrweb without the canvas. The page is right and the recording is slightly smaller than ours, but the slide is still missing.
- rrweb with the canvas sampled. The slide is there. At 1 frame a second the idle renderer used 8.4% of a core against 4.1% with no recorder, and at 4 frames 20.9%.
- rrweb recording WebGL commands. The slide did not replay and 21 s took 24 MB of JSON.
- Redraw the slide in the replay from the camera log. It would be sharp and small, but it needs the slide and its results to still exist. It was not measured.

## Decision

- rrweb records study sessions and its `Replayer` plays them inside our own panel, without rrweb-player. The version is pinned exactly, starting at 2.4.1.
- The canvas is sampled at 1 frame a second as WebP at quality 0.6.
- Our own log of keys, camera, task marks, clicks and loads continues beside the rrweb events, on the same clock.
- All inputs are masked, and so is the text of private, textbox and editable elements. rrweb does not mask their attributes, so a pass of ours lets only a short list of harmless ones through and masks the rest before an event is stored. Typed text is also masked where the page repeats it and in the recorded address. The test that plants a secret in every kind of field and decodes the stored parts guards this.
- Pictures are stored only from the slide canvas. Other canvases, videos and images leave no picture data, so the replay loads slide thumbnails from the app.
- The recorder runs inside the window that holds the task and hands its events to the study page when that is another window.
- The recorder and player are lazy chunks with neutral names on our own origin. A blocked chunk still shows the warning, and the log alone still replays.
- The player runs with `pauseAnimation: false`. rrweb replays the page, and our code shows the slide frame of the current moment as the background of the slide's canvas. rrweb's own canvas replay needs scripts allowed in the replay frame and decodes every slide frame up front, about 3.6 MB each at the viewer's size, so it is not used.
- The viewer keeps its drawing buffer in a recorded window only, so a slide that opened before the recorder loaded is still captured.
- Slide frames stop after 400 million characters in one page load, as a safety net. That is about 128 minutes of constant panning at the measured 2.31 MB a minute (calculated). The page, the pointer and the camera go on, and the recording carries a mark, so the replay says at that place that the pictures stopped.
- Slide frames are uploaded in their own parts, whose object names end in `.pictures.json.gz`, and the log names the part and place of each frame. The replay opens the log in pages, then loads only the picture parts around the play position and keeps at most 48 MB of them. While a picture loads the slide area is empty and says so. Recordings with frames inside the log open the same way, because the browser drops the frames and remembers where they were. [The measurement](../results/2026-12-24-ninety-minute-replay.md) covers both.
- Upload parts are cut by size as well as by time, to stay under the 2 MiB cap of ADR 0438.
- Recordings in the old format keep opening through the old frame reader, which stays for reading only.

## Consequences

- A replay shows the slide the participant saw, up to one second late. The camera log fills in the movement between frames.
- Recordings grow. The test session took about 320 KB gzipped against about 150 KB, and real tissue takes more, so storage needs a check after the first real session.
- Slide frames are pictures that no text mask covers. Study slides must carry no patient data, as before.
- rrweb is one more dependency to update. It is used only in study mode and does not weigh on the first page.
