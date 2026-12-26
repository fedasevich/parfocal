# Every export against the database, and back through the import

Date 2026-12-26, task PILOT-144 (every exported file says what the app shows, and comes back the same). Checked by reading the code and with tests on a local Postgres and object store, not on the deployed app and not in the QuPath program.

## Question

Does each exported file hold the values the database holds, in the units its format asks for, and does our own import read it back the same?

## Method

Every export module was read field by field against its tables. `apps/api/tests/test_export_round_trip.py` stores a run with a region with a hole, a region of two parts, a zone, an outlined cell, two more cells of which one is a point, scores, probabilities, two classes (one named `=2+3, žluč`), and a drawn region of interest, note and arrow. It exports the run, reads the file with the real ingest reader and compares geometry, class, kind, score and probabilities with what was stored, down to the stored byte. On the code before this task 13 tests of its first part fail, and 13 of the second part (the import into an annotation task and the zones).

## Faults found, all fixed

| File | What was wrong |
| --- | --- |
| Result set GeoJSON | The score sits in the measurement `Confidence`, and our import read only `score`, so every score was lost on the way back |
| Result set CSV | Our import took the note in the first line for the header and refused the file |
| Result set CSV | A region or zone came back as a cell at its centre. Such a row is now reported as unreadable |
| Result set CSV | A class name starting with `=`, `+`, `-` or `@` came back with the apostrophe that protects spreadsheets |
| Slide GeoJSON and result set GeoJSON | A zone came back as a region |
| Slide GeoJSON | A drawn region of interest or a note came back as an AI region. It is now skipped, as in Parfocal JSON |
| Parfocal JSON | A slide with a drawn region of interest, measurement, arrow or note broke our own schema. The schema now knows these four kinds, a line geometry and `text`, and allows 255 classes as the database does |
| Parfocal JSON | The model version, the run date, the class list and the slide's size and scale were missing |
| Parfocal JSON and both GeoJSON files | Class probabilities were in no file |
| Result set GeoJSON | A class outside the project had another colour than in the viewer |
| Slide, reviewed layer, evaluation and dataset GeoJSON | Classes had no colour, in the dataset only those outside the project, so QuPath picked its own |
| Reviewed classes CSV | The parts of a split region had an empty model class |
| Report PDF of an annotation task | The sign-off date was the day in UTC, not the reader's day |
| My data | An invitation was missing when the profile email has capital letters |
| Import into an annotation task | The level, scale and offset a Parfocal JSON states were ignored, so shapes landed in the wrong place without a word. They are now placed by the code the result import uses (`parfocal_common/placing.py`). A level without a scale, or a unit or value that cannot be followed, is refused with the reason. Shapes outside the slide are skipped and named |
| Dataset version | Zones of the AI were left out and not counted. `zones_left_out` is now in the manifest and on the dataset page. Nobody decides on a zone in a review, so they stay out. Versions frozen before keep their bytes and read as 0 |

## Format against field

"Yes" means it equals the database. "Test" means a test of this task compares it, and "read" means the code was read and older tests cover it.

| File | Position and units | Holes and parts | Class and colour | Score and probabilities | ID | Checked by |
| --- | --- | --- | --- | --- | --- | --- |
| Slide GeoJSON | Yes, level 0 pixels | Yes | Yes | Yes, 0 to 1 with 4 decimals | `T1.C5` and the full path | Test |
| Slide Parfocal JSON | Yes, with size and scale of the slide | Yes | Yes | Yes | Same | Test |
| Slide FlatGeobuf | Yes | Yes | Name, no colour | Score, no probabilities | Same | Read |
| Result set GeoJSON | Yes | Yes | Yes | Yes, score as `Confidence` | `T1.C5` as the name | Test |
| Result set CSV | Centre with 2 decimals | Not held | Name | Score | Same | Test |
| Heatmap PNG | Yes, scale in the text and `pHYs` | Does not apply | Does not apply | Stored byte, said in the comment | Set ID | Test |
| Reviewed layer, GeoJSON and Parfocal JSON | Yes | Yes | Yes | Not held | With part letter and `+` for people | Read, class CSV by test |
| Dataset version | Yes, scale per slide in the manifest | Yes | Yes, with class key | Not held | Same, with a stable UUID | Read |
| Patches, masks and COCO | Level pixels, with origin and scale in level 0 | Masks and COCO keep both | Class key | Not held | In COCO | Masks by test, rest read |
| Evaluation CSV files | Does not apply | Does not apply | Name, protected from formulas | Counts | Full path | Read |
| Evaluation GeoJSON and JSON | Yes | Yes | Yes | Not held | Full path | Read |
| Report PDF, Word and web page | Does not apply | Does not apply | Name | Rounded half up like the screen | Full path | Read, date by test |
| My data | Shapes are left out on purpose | Does not apply | Class ID | The AI's score is left out on purpose | UUID | Read, email by test |

Dates carry a time zone everywhere. Text is UTF-8. GeoJSON asks for outer rings that run counterclockwise, but its readers must accept both, and we keep the stored direction. A reviewer whose task hides the class or the confidence gets neither the new class list nor the probabilities, and `test_hidden_claim.py` and `test_blinding_sweep.py` still pass.

## The way back

| File | Comes back | Should it |
| --- | --- | --- |
| Parfocal JSON, slide GeoJSON, result set GeoJSON | Yes, everything | Yes |
| CSV and the same table as TSV | Cells as points at their centre, with class and score. Regions and zones are reported and skipped | No more than that. It is a table of centres, and GeoJSON is there for shapes |
| Heatmap PNG | Yes, value for value | Yes |
| Patch mask | Yes when one mask covers the whole slide, within a pixel along the edge. Parts of one region come back as separate regions | No. A mask of one tile does not know its place on the slide, `index.csv` does, and the GeoJSON in the same zip holds the shapes |
| FlatGeobuf | Not read by the result import, only by the annotation import in the browser | No, it is made for GIS tools |
| Evaluation JSON | Not read, it wraps several slides | No |

## The result set GeoJSON against what QuPath reads

QuPath's own reader (`QuPathTypeAdapters.java` on its main branch, read on 2026-12-26) takes `objectType`, `name`, `classification`, `measurements` as an object of numbers, and ignores keys it does not know. One exported file is checked feature by feature against these rules, and a real QuPath 0.7 export passes the same check. Ours has `annotation` for regions and zones, `detection` for cells, a class with `name` and three colour numbers, and the score as the measurement `Confidence`. QuPath does not read `probabilities` or our `kind`, so a file saved again by QuPath loses the probabilities and turns a zone into a region.

## Left open

- A cell without a score is stored as 0, so files say 0 as the app does. Regions keep "no score".
- A cell keeps only its outer outline and largest part. That happens at import, not at export.
- QuPath is not installed here, so no file was opened in it.
- Row numbers in messages about our CSV count from the header row, not from the note above it.
