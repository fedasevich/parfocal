# Evaluation metrics

How `parfocal_common.evaluation` turns reviewer decisions, decisions on queued objects and reviewed layers into the numbers of the evaluation report ([ADR 0084](../adr/0084-evaluation-metrics.md)).

## The engine takes plain inputs

The functions take `AiObject` (slide, kind, number, AI class, each reviewer's `ReviewDecision` and the decision on it), `Added` (an object a reviewer added, already deduplicated across reviewers) and `Areas` (per slide and class, the AI area, the consensus area and their overlap). They do no database or geometry work, so the API and the export worker can both call them. Whoever gathers the inputs computes the areas, with PostGIS (`ST_Area(ST_Intersection(...))` over `ST_Union`) or shapely.

## Rules worth remembering

- The consensus is the unanimous decision, else the decision on the queued object (`keep-ai` is agree, `go-with-reviewers` is disagree), else undecided. Unsure and undecided objects are counted but kept out of precision and sensitivity.
- A disagree consensus is also a false negative for another class only when every disagreeing decision has `wrong_class` among its codes with the same class. The reason counts take each code of a disagreeing decision once, so a decision with two codes adds one to each, and Unsure codes stay out of the "Why reviewers disagreed" counts.
- Every rate is a `Ratio` with its numerator and denominator, and a zero denominator gives `None`, never 0.
- Cohen's kappa is computed per pair of reviewers over the objects both judged, with agree, disagree and unsure as categories. `fleiss` reproduces the textbook example (κ ≈ 0.210, 10 subjects, 14 raters, 5 categories), and returns `None` when the subjects do not all have the same number of raters.
- The fixture `packages/py-common/tests/fixtures/evaluation-task.json` holds the hand-computed values. The two reviewers there give κ = 51/87.

## Reads that belong together go in one statement

One round trip to the deployed database takes about 12 ms, so the number of statements that wait for each other sets the time of a page. `shared_reads.py` starts several read helpers at once on the same connection and sends the statements that wait at the same moment as one `UNION ALL`. Each read keeps its own SQL, order and row-level security. Use `async with shared_reads(connection) as reads`, give every helper `reads.connection`, and never run two helpers at once on the plain connection. A `text()` statement joins only after `.columns(...)`, and a function such as `ST_AsGeoJSON` needs `type_=`, or that read goes alone. `test_query_counts.py` holds the numbers and `test_shared_reads.py` compares joined answers with one by one answers (PILOT-189, the evaluation page asks the database a few questions). The project, task, slide, Home and history reads use it too since PILOT-191 (the other busy pages send few statements). Joining changes the query plan, so rows that tie in `ORDER BY` can swap places. Give an order that can tie a last column, such as the task number. An error that a refused person must not see comes from a read started after the check, because the first started read that fails is the one that answers.

## The task evaluation endpoint gathers the inputs

`GET /api/review-tasks/{id}/evaluation` (`parfocal_api.evaluation`) is for project owners and viewers, and reviewers get 403 `evaluation-hidden`. It builds the engine inputs from the database:

- AI regions take their class from the result set's class list, mapped to the project class when there is a mapping. Cells have no class in the database, because their classes are in the chunk files, so they count as `unclassified` until the cell summary is in storage. TODO: read cell classes from the summary then.
- Added objects from different reviewers are matched one to one, best match first, when two regions overlap at IoU 0.5 or two cells' centroids are within 4 µm, or 16 px without a scale ([ADR 0458](../adr/0458-counting-rules-have-a-number.md)). `apps/api/tests/second_count.py` counts every number a second time. Change it only with a source, and run `PARFOCAL_SECOND_COUNT=long` after a change to a counting rule.
- `outlines_in_force.py` decides which outline or parts of a region count ([ADR 0461](../adr/0461-a-split-region-is-its-parts.md), a split region is its parts). A new reader of outlines goes through `task_facts`, `agreed_drawing` and `swallowed`, never through `review_edits` directly.
- A region that a reviewer merged into another needs no answer from them (`absorbed` in `outlines_in_force.py`), and `merged_into` in the object list names its keeper. The counting is unchanged. An answer given before the merge still counts, and without one the region is undecided for that reviewer, like a deleted region.
- Region areas come from one PostGIS query per slide and class: the union of the AI's regions, the union of the agreed regions (reshaped where a reviewer reshaped them) and the added regions, and the area of their intersection. The task does not store an order of reviewers, so the reshape that counts is the earliest one saved, not "the first reviewer in task order" as ADR 0084 puts it.
- Opinions are summarised per question of the task's pinned form.

## Read-only report links

`parfocal_api.report_links` lets the project owner create, list and revoke links under `/api/review-tasks/{id}/evaluation/links`. `GET /api/shared-reports/{token}` needs no sign-in and returns `SharedReport`, a copy of the evaluation without ids, presets, display settings or free text answers, with reviewers named Reviewer A, B and so on. Links last 30 days and end when their creator leaves the workspace, a revoked or expired one answers 410 `report-link-gone`, and every opening is audited as `report-link.opened` ([ADR 0236](../adr/0236-read-only-report-links-show-only-numbers.md)). Add a new `Evaluation` field to `SharedEvaluation` only on purpose.

## The geometric scorer counts pixels as squares on a 4x grid

`parfocal_ml.scoring` rasterises each predicted ring by centre sampling on a 4x supersampled grid, where a label pixel's centre sits on its integer coordinate, so its edges are at ±0.5. A ring through the boundary pixels' centres covers only part of the nucleus (9 of 16 fine cells for a 4-pixel square), and a ring on the true edge scores 1. A ground-truth nucleus more than half inside the ignore mask is dropped, and so is a ring mostly inside it. The POC's stored `region.all.json` is stale for `classical-batch` and `pathosam-auto-hv`, so compare against the POC scorer itself, not that file ([result](../results/2026-10-18-geometric-scorer-reproduction.md)).

## Datasets come through the registry

`parfocal_ml.datasets.REGISTRY` lists every evaluation dataset with its role, licence, source and citation ([ADR 0093](../adr/0093-evaluation-metrics-and-datasets.md)). `fetch` downloads an archive into `~/.cache/parfocal/datasets/<name>/` (or `PARFOCAL_DATASETS_DIR`) and refuses it unless its size and MD5 match what Zenodo publishes, and `samples(name)` reads images, instance labels, vague areas and the organ or slide straight from the zip. A dataset without a public download raises `ManualDownloadError` with its source. An archive that is already on disk can be symlinked into the cache under the published file name. TNBC v1.1 has three nuclei fewer than the copy the POC used ([result](../results/2026-10-18-dataset-loaders.md)).

## Typing is scored on viewer classes with a temperature fitted on another fold

`parfocal_ml.type_evaluation.evaluate` takes probabilities already mapped to the viewer classes (`mapped` turns dataset labels into viewer classes, such as PanNuke's five into four). The temperature is fitted on a different fold by NLL over 0.50 to 10.00, and only the calibrated probabilities go into the bands, while accuracy, recall and precision do not change with it. Doc 29 rounds 0.955 to 96%, so compare against the POC's `calibration.json`, which keeps three decimals ([result](../results/2026-10-18-typing-calibration-reproduction.md)).

## How good the AI's scores are uses the same consensus

`parfocal_common.score_quality` counts right and wrong objects at every cutoff from 0.00 to 1.00, and `evaluation_scores.py` puts them into `Evaluation.scores` (PILOT-154, the evaluation shows how good the AI's scores are). The rules are these.

- Right and wrong come from `consensus`, never from a second definition. An object whose consensus is not sure or undecided is left out of every number and counted in `coverage.left_out`.
- A right object below the cutoff counts as missed. Sensitivity divides by what the reviewers confirmed, added or gave another class, so an object that both the AI and the reviewers missed is in no number.
- Drawn slides and added objects have no AI score. A cell stored with score 0 has none either, because an import writes 0 for a file without scores.
- Every share in the block is a percentage, and it is never rounded to all or nothing: it reads "over 99%" or "under 1%". Below 5 kept objects the sentence gives the count, and both lines of the picture stop.
- Every score band has the same width on the picture, so the height alone shows the count. The axis is stretched inside each band and its ticks are the band edges, and the lines and the cutoff use the same axis.
- `packages/test-fixtures/score-cases.json` holds the difficult cases with their sentences. `test_score_cases.py` checks the paper and `score-cases.spec.ts` the screen against the same file, because the sentences exist once in Python and once in TypeScript.
- The score bands are `BAND_CUTOFFS`, and the limits of 20 judged objects and 5 per band are those of `track_record.py`.
- A version signed before this has `scores` null and says so. The block `ai-scores` keeps its cutoff in the report layout, and without one it takes `score_cutoff` of the task's display settings. The shared report link leaves the scores out.

## Measurements per region

`region_measurements.py` answers the table and its CSV for one result set and for a whole review task (PILOT-155, a table of measurements per region). The rules are these.

- A cell belongs to a region when its centre lies inside, by `ST_Contains`. The centre is the mean of the outline points that the cell summary stores. A centre in a hole or exactly on the outline is outside.
- The area is `ST_Area` without the holes, times the pixel size in both directions.
- A cell in two overlapping regions counts in both rows. The slide total counts it once and measures the union of the regions. The task total adds up the slide totals.
- Zones, where the AI is unsure, are not regions and are left out.
- Without a pixel size the mm² values are null. The task total has none either when one of its slides with regions has none.
- It measures the AI result as it was found, without the reviewers' changes.
- It reads only `summary.pfc`, never the cell chunks. A grid of 64 by 64 squares pairs cells with regions before PostGIS tests them, because a plain join tested every cell against every region. The times are in [the result file](../results/2026-12-26-region-measurements.md).
- A task that hides the class gets no class names and no counts per class, and a hidden AI answers 403. The task table is only for people who may read the evaluation.
