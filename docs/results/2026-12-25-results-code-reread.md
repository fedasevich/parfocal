# The code behind the results, reread line by line, parts 1 and 2

- Date: 2026-12-25
- Task: PILOT-126 (the code behind the results is reread line by line for wrong numbers)
- State: parts 1 and 2 are read, compared with a second calculation or a case worked out by hand, and fixed. What is open is at the end.

## Files read

`packages/py-common/src/parfocal_common/evaluation.py` (816 lines), and in `apps/api/src/parfocal_api`: `evaluation.py` (634), `evaluation_versions.py` (602), `evaluation_rescores.py` (338), `evaluation_past_versions.py` (176), `evaluation_snapshot.py` (41), `evaluation_report.py` (420), `evaluation_paper.py` (1,155), `evaluation_paper_inputs.py` (87), `slide_result_stats.py` (356), `task_timing.py` (119).

`review_decisions.py` (640), `review_decision_batches.py` (391), `disagreements.py` (1,181), `disagreement_queue.py` (970) and `adjudications.py` (644). In a later session their first lines were searched for constants, functions and classes, and `disagreements.py` was read from line 160. They hold imports, answer models and error classes, and no arithmetic was seen.

Also read, because the numbers come from them: `agreement.py`, `disagreements.py` and `rescore.py` in `parfocal_common`.

## Fixed

Both are printed report faults, and no stored number changes. The tests are in `apps/api/tests/test_results_reread.py` and failed before the fix.

| Severity | Place | Fault | Fix |
|---|---|---|---|
| Serious | `Builder.worst` in `evaluation_paper.py`, and `report-pages.tsx` | The worst objects table put answers in user ID order under names in assignment order, with no gap for a missing answer. An answer could stand under another reviewer's name. | Each answer is looked up by its reviewer, and a missing one is an empty cell. |
| Serious | `Builder.appendix` in `evaluation_paper.py`, and `decisionCell` in `appendix.ts` | An object settled by keeping a reviewer's type counts as disagree, but the objects appendix printed "Agree" on an agree task. | It prints "Disagree". |

The Python side has the tests. The screen side has the same change, checked by the type check only.

## Fixed in the second session

### A queue decision counts only while the queue shows its object

`rulings_in_force` in `queue_rulings.py` is the one rule. The evaluation, the final layer and the consensus export use it, and the queue follows it by its own list. A queue decision and its settled outline count while every reviewer has submitted the slide and the object still belongs in the queue. When the reviewers come to agree, the decision is kept but does not count. When they disagree again it counts again, and the queue shows it as decided, where the owner can change or clear it. This follows ADR 0413 (the settled outline is a copy on the queue decision), where a decision is about the object and survives later changes by reviewers.

In the test case true positives go from 1 to 2 and false positives from 1 to 0. The change can go in either direction, towards what the reviewers agreed on. While a slide is reopened, an object the reviewers differ on counts as undecided until the slide is submitted again.

### A decision, a submit and a sign-off wait for each other

`review_locks.py` locks the task row first and the reviewer's assignment row second. A reviewer's answers, corrections, skips and opinion share both rows. Submit and reopen share the task and take the assignment alone. Queue decisions share the task. Sign-off, reopening a task, a new version, hand-over, deactivation, withdrawal and changing the task settings take the task alone. The state is read after the lock.

No formula changes. An answer that arrives during a submit or a sign-off is now refused with 409 instead of being saved after it.

The time of one decision was measured with the locks on and off in turns in the same test, 600 decisions each, on the owner's Mac with other work running.

| Run | Middle before | Middle after | 95th value before | 95th value after |
|---|---|---|---|---|
| 1 | 9.46 ms | 9.71 ms | 12.74 ms | 13.61 ms |
| 2 | 7.99 ms | 8.25 ms | 12.83 ms | 12.79 ms |

### The other five faults

| Place | Fix | Number in the test case, before and after |
|---|---|---|
| `answers_in_force` and `drawn_in_force` in `review_locks.py` | A reviewer who handed a slide over is out of the evaluation, the report, the final layer, the exports and the slide numbers. Their decisions, opinion, redraws and added objects are kept but not counted. | True positives 1 to 2, undecided 1 to 0. The change can go either way. |
| `region_areas` in `evaluation.py` | Only regions in the scope of the task count for Dice. A task with AI regions and none in its scope has no Dice. | Dice 0 to no value. It can only take away regions nobody was asked about, so Dice mostly goes up or disappears. |
| `AREAS` in `evaluation.py` | Dice takes the settled outline first, then the earliest redraw of a reviewer the queue decision upheld, then the AI outline, as the consensus export does. | Dice 0.40 to 0.22. The change can go either way. |
| `SAME_ADDED` in `evaluation.py` | Added cells are one object within 4 micrometres, and within 16 pixels only when the slide has no scale. | At 0.5 µm per pixel, 1 to 2 missed cells. Coarser slides than 0.25 µm per pixel get more missed cells, finer ones get fewer. |
| `slide_durations_of` in `evaluation_report.py` | The time ends at the submit. Pauses inside still count, so the column is now called "Start to submit" on the screen, in the report and in the template editor. | 60 minutes to 1 minute. The time can only go down. |

### Suspicions that were real

| Suspicion | Fix | Number in the test case, before and after |
|---|---|---|
| The headline Dice showed the first class only | `overall_dice` is the mean over slides, and within a slide the mean over its classes. The tile and the comparison table use it. | 1.00 to 0.75 |
| A scale question had no counts | `summarise` counts the answers of a scale, so the opinion block shows its bars. | No bars to one 4 and two 5 |
| `retyped_to` did not know the class of the queue decision | The class the owner or adjudicator picked or kept is the missed class. Without one the reviewers' class counts as before. | Missed objects of the picked class 0 to 1 |
| `slide_result_stats` ignored queue decisions | The viewer's slide numbers follow the queue decision when the reader may see every answer behind it. "Cells agree" is now a share of cells, as in the report. | 75% to 50% |

### Signed versions

`Evaluation.rules` names the counting rules. Everything counted before this change is rules 1, and `COUNTING_RULES` is now 2. The next change of a rule raises it.

A signed version keeps its stored numbers. The test signs under the older rules, changes the rules and reads the same numbers from the version and from the evaluation of the task. Before this change the evaluation page of a signed task counted again on every read, so a new rule would have moved its numbers. It now shows the stored version, and so do the report, its downloads and shared links.

There are three exceptions. A signed task the owner changed after sign-off is counted again, now by rules 2, and says that it was changed. A version signed before the app kept a full snapshot has its evaluation stored, but its confusion table, worst objects and slide times are counted again. The CSV and GeoJSON lists of objects, and the slide numbers in the viewer, are always read from the rows and not from the signed version.

A person sees the rules in the note on intervals, on the screen and in the printed report, as "The numbers follow counting rules 2." An old signed version says rules 1.

## The second calculation

`apps/api/tests/second_count.py` counts every number again from plain rows. It was written from ADR 0084 (evaluation metrics), ADR 0072 (decisions), ADR 0080, 0133 and 0412 (the three rules of the queue), ADR 0071 (matching of objects) and the textbook formulas, before `evaluation.py` was opened, and it imports nothing from the app. It uses rectangles, so its areas are exact without PostGIS. `random_tasks.py` makes the tasks from fixed seeds and `test_second_count.py` compares them with the evaluation, the report, `decisions.csv` and `objects.csv` over HTTP. The test names 30 cases and fails when one of them does not occur.

552 tasks and 84,788 numbers were compared. After the fixes none differs. The long run takes 43 seconds with four workers (`PARFOCAL_SECOND_COUNT=long`), and the part for ci takes 13 seconds. The 95% intervals of Krippendorff's alpha and Dice were compared with an own resampling of 12 tasks with another seed. The other bootstrap intervals were not.

### Where the app was wrong

| Place | Fault | Number in the test case, before and after |
|---|---|---|
| `first_of_each_match` in `evaluation.py` | Two cells one reviewer drew close together became one when a second reviewer's cell lay near both. ADR 0071 matches one to one, best match first. | Missed objects 1 to 2. Sensitivity and F1 can only go down. |
| `added_objects` in `evaluation.py` | A region two reviewers added went into Dice as the union of both outlines, while the exports hold the first one. | Dice 0.625 to 0.667. The change can go either way. |
| `region_areas` in `evaluation.py` | A cells task on a slide without AI regions got Dice 0 when somebody added a region. | 0 to no value. Found by reading, no hand case. |
| `full_rater_rows` in `parfocal_common/evaluation.py` | Fleiss' kappa needed the same people on every object, so one slide handed over removed it. Fleiss (1971) needs only the same number of ratings. | No value to -0.2 |
| `slide_durations_of` in `evaluation_report.py` | "Start to submit" also averaged in reviewers who had not submitted, and the days from assignment to submit of one with no recorded work. | About 4.7 days to 1 minute |
| `version_of` and the report header | After a signed task was reopened, the files said version 1 and the header said signed, over live numbers. | Version 1 to 2, and draft |
| Reviewers in the header | It counted people who had handed over every slide, and always said "blind". | 3 blind reviewers to 2 reviewers |
| `original` of a re-score | It covered every slide of the task beside a score of some slides. It now covers the same slides, counted by the current rules. | 2 to 1 true positives |

The first three rows and Fleiss' kappa belong to counting rules 2, which are not released yet.

### Where the second calculation was wrong

- It counted an undecided cell in the share of cells that agree with the AI. ADR 0084 leaves undecided objects out.
- It read a queued object left open on purpose as the reviewers' shared answer. ADR 0133 calls it open, so it is undecided.
- It took a redraw only from a reviewer who agreed, also without a queue decision. ADR 0084 takes the first reviewer who reshaped the region.
- It gave a Dice of 0 to a task with AI regions but none in its scope. The rule above gives none.

### What the ADRs do not say

| Question | What is counted |
|---|---|
| Do answers count before the slide is submitted? | Yes, the draft evaluation is live. |
| Is an object nobody judged yet undecided? | Yes. |
| Is the spread of a scale divided by n or n - 1? | By n, the spread of the answers given. The second calculation first used n - 1. No screen or report shows it. |
| Does an undecided region stay in the AI area of Dice? | Yes, so Dice of a draft is low until the queue is empty. |
| When does the time of a cleared decision start? | The row is gone, so the time starts at the next thing the reviewer did. |

## Speed of a large task

One task with 200 slides, 33,400 objects, three reviewers and 100,200 decisions, in a local database on the owner's Mac. The best of two to five calls, one call for submit. Two runs of the same code differed by up to 40%.

| Call | Before | After |
|---|---|---|
| Evaluation page | 5.2 to 7.0 s | 2.6 to 3.5 s |
| Report | 1.7 s | 1.3 s |
| One decision | 0.02 s | 0.03 s |
| One submit | 1.4 s | 1.1 s, not changed |
| One queue decision | 1.97 s | 0.04 s |
| Disagreement queue, 6,713 rows | 2.5 s | 3.0 s, not changed |

- The bootstrap of Cohen's kappa added up a table per slide by dictionary, 2,000 times for each pair. It adds columns now and gives the same intervals.
- A queue decision built the whole queue twice. It reads one slide now.
- Cell classes took two queries per slide and take two for the task.
- `region_areas` still runs one query per slide and class, 0.2 to 0.35 s here. Submit and the queue read every decision of the task, because they show the count of the whole queue.
- The re-score, which compares every pair of cells, was not measured.

## Suspicions checked

- Real and fixed in part 2: the adjudicator saw at most two reviewers, and A and B could be different people on two objects.
- Real and fixed: the header of a reopened task, the re-score of some slides, and "blind reviewers" in a task that is not blind.

## Numbers and their checks

Every number of the evaluation, the confusion table, the slide table and the two CSV files is compared by the second calculation. The text of the PDF, Word and web report is compared for the hand case of part 2.

## Part 2

### Files read

`training_exports.py`, `dataset_versions.py`, `reviewed_export.py`, `annotate_sign_off.py`, `annotation_exports.py`, `patch_exports.py`, `evaluation_exports.py` and `final_layers.py` in `apps/api/src/parfocal_api`, without their import blocks.

### Fixed

| Severity | Place | Fault | Fix and test |
|---|---|---|---|
| Serious | `disagreement_queue.py` and the adjudication screen | With three reviewers the third answer was missing, and with one the screen spoke of a second reviewer who was not sure. A and B were filled per object. | The answer has a list `reviewers`, each with a letter. `reviewer_number` on the assignment gives the letter. The database sets it once per person and task, and it survives a hand-over, a return and the removal of somebody else. `test_adjudicator_letters.py` covers one, two and three answers, a hand-over and the outline of the third reviewer. `adjudicate-every-reviewer.spec.ts` covers the screen. |
| Medium | `annotate_sign_off.py` and `annotate_layer.py` | An object drawn while the owner signed off an annotate slide was saved into the signed layer without a reason. | Sign-off locks the task and the shared layer shares the lock, as review tasks do. `test_a_shared_object_waits_for_a_sign_off_in_progress` fails without the lock. |

The queue said "both" for three reviewers and named one of three who disagreed. It says "all" and names them now. No number of the evaluation changes, so the counting rules stay at 2.

### Speed of submit and of the queue

The queue still covers the whole task, because its counts do. The database now leaves out every object on which all answers are "agree", and the rule in Python decides on the rest. Measured on one slide with 33,391 copied objects, three reviewers and 100,173 decisions, in a local database, with the filter off and on in the same run. The rows of the queue were equal. This is not the task with 200 slides of part 1, so the times do not compare with that table.

| Call | Filter off | Filter on |
|---|---|---|
| Task states, best of four | 2.33 s | 0.74 s |
| Disagreement queue with 6,679 rows, best of four | 2.11 s | 1.07 s |
| One submit, one call | 4.09 s | 1.55 s |

### The nine suspicions

| Suspicion | Answer | Fix and test |
|---|---|---|
| The split goes by slide | Real, serious. The app knows no patient and no case, and a folder is what a case became in [ADR 0450](../adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders). Two slides of one folder, or the same file uploaded twice, could land on both sides. | [ADR 0459](../adr/0459-dataset-sides-go-by-folder.md) (dataset sides go by folder). `test_a_dataset_keeps_every_folder_on_one_side`. |
| Retired and retyped outlines | Real, serious. A region that was redrawn and then split reached the final layer with the outline from before the split. After a merge the joined outline and the swallowed region were both exported, so one area was in the dataset twice. A cell that was only retyped was missing from the reviewed layer, and a reshaped cell or a split part lost its class. | Retired edits are left out. A swallowed region has the state `merged` in the final layer. Cells and parts keep the class of the AI object. |
| Class names in the slide export | Real, medium. The file held the class name of the model file. | It holds the name of the mapped project class. |
| A type given on an agreed object | Real, medium. The dataset had the new type and the consensus files had the old one. | The consensus files use the type too and say `retyped`. The evaluation still counts the answer "agree" as agree. |
| Missing locks | Real, medium for the final layer and the re-score. A build did not wait for a decision in progress. A change that began before a build and ended after it left the layer marked as current. | Both take the task lock, and the times are taken from the clock and not from the start of the transaction. Freezing a version already waited, and now it also reads the task after the lock. |
| T1 of several slides in `annotations.geojson` | Real, medium. | The `id` of a feature is the full path, as in `objects.csv`, and `parfocal.slide_id` names the slide. `parfocal.id` is still the short ID. |
| A class name that starts with "=" | Real, medium. | Every CSV file of the server puts an apostrophe before text that starts with "=", "+", "-" or "@". The app writes no Excel file. The table that the viewer saves as CSV is written in the browser and is not changed. |
| The answer to a submit | Real, medium. The answers to submit and reopen held the state of the other reviewers in a blind task. | Both give what the states page gives. |
| Work that grows with the square of the slides | Real, see the table below. The zip is held in memory. | Decisions are read once per task. The memory grows in line with the objects and is left as it is. |

The tests are in `test_export_suspicions.py` and `test_export_hand_case.py` in `apps/api/tests`, and they fail without the fixes. The one exception is the wait of a frozen version, which passed before.

Two people assigned at the same moment could get the same `reviewer_number`. The trigger of migration 0185 (reviewer numbers) now locks the task first. The test uses two connections and one insert of two people.

Measured once each in a local database, regions only, three reviewers, 200 regions on every copied slide, queue decisions on every eighth region or more. With 200 slides the old code was stopped after six minutes of computing without an end.

| Call | Old, 50 slides | New, 50 slides | New, 200 slides |
|---|---|---|---|
| Sign-off, which builds the final layer | 13.76 s | 4.22 s | 16.24 s |
| Build the final layer again | 12.14 s | 0.89 s | 3.57 s |
| `annotations.geojson` | 39.17 s | 0.98 s | 4.21 s, 34,658 objects, 13.6 MB |
| `annotations.json` | 27.40 s | 1.02 s | 3.98 s |
| `objects.csv` | 0.52 s | 0.51 s | 1.96 s |
| Dataset zip | 1.48 s | 1.71 s | 6.62 s, 1.9 MB |
| Peak Python memory of the zip | 25.6 MB | 25.6 MB | 103.6 MB |

### The case worked out by hand

`hand_case_support.py` builds two slides of 0.25 and 0.5 µm per pixel, three reviewers and nine AI regions, with a changed type, a changed outline, a region that everybody rejects, an added region, a settled disagreement, a merge and a split. The final layer by hand is seven regions on the first slide with 625, 625, 312.5, 1,250, 1,250, 625 and 312.5 µm², and one of 1,250 µm² on the second. The masks by hand have 45,000 pixels of class 1 and 35,000 of class 2.

GeoJSON, Parfocal JSON, CSV, a frozen dataset version, its patches and masks, and the reviewed layer were read back with shapely, json, csv and PIL. Before the fixes these differed: region T6 was exported beside the merged T5, T2 had its old class in the consensus files, the parts of T7 had no class, the slide export had the names of the model file, and T1 occurred twice. After the fixes all objects, classes, areas, coordinates and mask pixels are equal.

The final layer holds a split region whole, as [ADR 0415](../adr/0415-a-review-tasks-final-layer-is-an-append-only-snapshot-per-slide.md) (the final layer is a snapshot per slide) says. Only the reviewed layer of the person who split it holds the parts.

### Reports, links and the KPI page

`evaluation_documents.py` (730 lines), `report_template.py` (860), `report_links.py` (416) and `ai_corrections.py` are read, and `task_timing.py` was read in part 1. The PDF, Word and web report are made from the same tables. For the hand case their text was read back, and recall, precision, F1, Dice, Cohen's kappa and Fleiss' kappa equal the evaluation. The shared page equals it too.

- Medium and fixed: the shared page gave the letters A and B in the order of the user IDs, so Reviewer A there could be Reviewer B for the adjudicator and in the dataset. It uses the reviewer numbers now.
- Light and fixed: the KPI page said "retyped or deleted", but a redrawn nucleus counts as a correction too.
- The part of `report_template.py` for review tasks is used only by tests. The app uses it for annotate tasks.

### Checks after the changes

The second calculation in its long form passes (11 tests). `adjudicate-every-reviewer.spec.ts` and `disagreements.spec.ts` pass on the built app, 56 of 56 in one run with one worker. The empty page on a cold dev server and the failure for "Daniel sends" did not come back, so no fault of the app is shown for them.

### Files made earlier

No number of the evaluation changes through part 2. Files made before this change can differ:

- A dataset or patch zip where `manifest.json` has `split` without `split_by` was split by slide. A new one says `"split_by": "folder"`. Freeze a new version before training on slides that share a folder.
- A dataset of a review task can hold a merged region twice, or an outline from before a split. The task has such a region when the reviewed layer of a reviewer has `aliases` or a part such as T7a. The final layer of a task signed off earlier is not rebuilt by itself. Press Build again on its Dataset page and freeze a new version.
- `annotations.geojson` made earlier has short IDs such as T1 as feature `id`. Its classes, and those of `annotations.json` and the consensus files, are the ones of the AI where a reviewer agreed and gave another type.
- A slide export made earlier has the class names of the model file.

## Not done

- `evaluation_documents.py`, `report_template.py`, `report_links.py` and the server code of the KPI page are not read.

## Found on the deployed app after rules 2

Medium. Dice counted every AI region that nobody had settled as wrong. On the deployed app the task "Half done review" showed 0.242, half of the 0.484 of "Submitted review", and tasks without any decision showed 0. The second calculation agreed with the app, because ADR 0084 (evaluation metrics) does not say what an unsettled region does to Dice. Since rules 3 an undecided or unsure region is left out, as in precision and sensitivity. Tests: `test_dice_leaves_out_regions_nobody_has_settled`, and the 552 random tasks agree again. A Dice of a task in which every region is settled as agree or disagree does not change.

## The open points closed

- A merge or a split that not every reviewer made is in the disagreement queue now, as the ADR about merges and splits as disagreements says. In the hand case T5 (merged) and T7 (split) are asked. A split still cannot be settled, and the queue says that the region stays whole.
- Every CSV that the web app writes goes through `csvCell` in `apps/web/src/csv-cell.ts`, with the rule of `csv_safe.py`.
- A result without cells answers 200 with an empty typer instead of 404.
- An owner of a task signed by older counting rules reads that on the evaluation page, with the way to count again.
- A dataset version shows whether it was split by slide or by folder. A final layer from before the merge fix counts as out of date when a reviewer merged or split a region, so the Dataset page asks for a new build.

### The slow evaluation of the cell task

13 slides with 60,000 cells each in 20 chunks, 30 random cells per slide, a local database on the owner's Mac, the best of three calls. No query is slow: 23 queries take 14 to 34 ms together and the slowest 2.6 ms. `EXPLAIN ANALYZE` of the list of chunks says 0.4 ms. The page read all 260 chunk files one after the other to find the class of 390 cells. It reads 16 at a time now and keeps only the cells it needs.

| Storage | Before | After |
|---|---|---|
| Local storage | 0.90 s | 0.21 s |
| 20 ms added to every read, to stand in for R2 | 7.43 s | 0.49 s |

On the deployed app (v0.138.0) "Cell typing tour" answered in 1.3 s, with 17 evaluations asked at the same time. It took 6.9 s before.
