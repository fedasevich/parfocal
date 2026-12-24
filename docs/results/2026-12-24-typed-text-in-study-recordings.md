# Result: typed text and pictures in study recordings

- Date: 2026-12-24
- Backlog: PILOT-112 (study recordings are stored in R2 and not in the main database)
- Kind: baseline
- Commit: the recorder of 9eb823f2 (PILOT-098, record the study with rrweb) against the recorder of this task
- Environment: Apple Silicon Mac, macOS 15, headless Chrome through Playwright, fake API
- Data: fake slides and the invented name "Jane Doe 1970-01-01"

## Question

One earlier test run found the typed name "Jane" in a stored recording, and nobody saw where. Can typed text or a picture with private content reach a stored part?

## Method

`apps/web/e2e/recorded-text.ts` reads the stored parts event by event. It decodes every picture and every data URL, searches the decoded bytes and all other text for the name (plain, URL encoded and base64 encoded), and follows each canvas picture back to the element it came from. A hit outside a picture fails, and so does a picture that is not from the slide canvas.

Two sessions were recorded. The first is the session of the replay test, 6 runs under the old recorder. The second types the name into a text area, an editable element and the search page, repeats it on the page and draws it on a private canvas, a plain canvas, a video and an image. It ran under both recorders.

## Results

| Session | Recorder | Name outside pictures | Pictures not from the slide canvas |
|---|---|---|---|
| Replay test, 6 runs | old | 0 | 11 a run, all inlined slide thumbnails |
| Replay test, 2 runs | new | 0 | 0 |
| Name typed and repeated, 1 run | old | yes, in page text on both pages | not reached, the check stops at the first failure |
| Name typed and repeated, 2 runs | new | 0 | 0 |

The old check searched for the letters inside the base64 of a picture unless it removed them first. Over the 6 old runs the slide pictures held 1,253,104 base64 characters. A random four-letter word was found 0.0757 times in them on average, and 0.0747 is expected by chance. "Jane" was found 0 times in the 6 stored files. "Doe" was found once in each of 2 files, only inside picture data.

## Interpretation

The old recorder had real leaks. Text typed in a field was masked in the field, but not where the page repeated it, for example "Nothing matches ..." on the search page. By reading the code, a search also went into the page address that the recording keeps, and sent comments and text labels on a slide were stored as plain page text.

A chance match inside a picture is possible, but in a file of this size it is expected in about 1 to 2 runs of 100 for "Jane". The stored file of the earlier run is gone, so its cause is **not established**. The session of that test does not repeat the name on the page, so the leaks above are not shown to be its cause either.

The slide canvas itself draws object IDs from the results, never typed text. Text labels on a slide are page elements.

## Follow-ups

- The recorder masks typed text where the page repeats it, search words and tokens in addresses, comments, notes and text labels. It stores pictures only from the slide canvas, so a replay loads slide thumbnails from the app.
- Typed text shorter than 3 characters is masked in its field only, not where the page repeats it.
- A typed text that the page changes before repeating it, for example to capitals, is masked only in the marked places.
