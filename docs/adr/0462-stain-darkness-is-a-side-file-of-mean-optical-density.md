# 0462. Stain darkness is a side file of mean optical density per cell

- Date: 2026-12-27
- Status: Accepted
- Deciders: Claude, after a second opinion from Gemini 4 Carbon
- Backlog: PILOT-164 (every cell knows how dark its stain is), PILOT-165 (a doctor picks the dark cells with a cutoff and sees them change at once)

## Context

Counting stained cells needs a darkness per cell, a cutoff that a doctor moves live, stain colours that can be corrected per slide, and corrections by hand. A finished result set never changes ([ADR 0077](0077-result-sets.md), result sets), and a set can hold 1.6 million cells.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| 1. One brown and one blue value per cell | Smallest file | New stain colours mean reading the slide again |
| 2. Mean optical density in red, green and blue per cell | Separating stains is a linear step, so brown and blue follow for any stain colours in the browser and on the server | Cannot clamp negative values pixel by pixel |
| 3. A finer measure such as the brownest part of a nucleus | Could see small dots | Tied to one choice of stain colours, and it measured no better ([result](../results/2026-12-27-stain-darkness-against-marker-truth.md)) |
| A. New columns in the cell chunks | One file | Rewrites finished sets and slows every tile |
| B. A file beside the set, in the order of its summary | Finished sets stay as they are, only this feature loads it | One more file |

## Decision

Options 2 and B.

- `stain.pfc` lies beside `summary.pfc`, one row per summary row, with the mean optical density of the nucleus in red, green and blue as whole numbers of 1/25,000. 65,535 marks a cell that could not be measured. The header keeps the white of the glass and the micrometres per pixel it was read at.
- A background job of the ingest worker makes it when a person asks. It reads the slide near 0.5 µm per pixel inside the isolated parser.
- A count is its own row (`stain_counts`) with an owner that is empty for the shared count, so a count per reader can come later without moving data. Its settings are kept as numbered revisions with their author, and undo writes the earlier settings as a new revision. Marks by hand hang on the count and always win over the cutoff.
- The browser and the server work the numbers out by the same rules, checked against one shared example file.

## Consequences

- Only nuclear stains such as Ki-67, ER and PR are supported. Membrane scores (HER2, PD-L1) need cell borders, and the app says so.
- Darkness depends on section thickness, staining time and scanner, so a cutoff is not carried from slide to slide by itself.
- No cutoff is suggested from marked cells, and stain colours are not guessed. A person picks one brown and one blue cell.
