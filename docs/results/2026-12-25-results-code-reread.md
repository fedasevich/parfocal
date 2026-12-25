# The code behind the results, reread line by line, parts 1 and 2

- Date: 2026-12-25
- Task: PILOT-126 (the code behind the results is reread line by line for wrong numbers)
- State: part 1 is read, compared with a second calculation and measured. Of part 2 the files listed below are read, two faults are fixed and the suspicions at the end are not checked yet.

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

Every number of the evaluation, the confusion table, the slide table and the two CSV files is compared by the second calculation. The PDF, Word and web page print the same answers and were not compared number by number.

## Part 2

### Files read

`training_exports.py`, `dataset_versions.py`, `reviewed_export.py`, `annotate_sign_off.py`, `annotation_exports.py`, `patch_exports.py`, `evaluation_exports.py` and `final_layers.py` in `apps/api/src/parfocal_api`, without their import blocks. They were read once. No export was yet worked out by hand or read back with shapely.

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

### Suspicions not checked

None of these has a repeatable case yet, so none is a finding.

- `set_classes` in `annotation_exports.py` writes the class name of the model file, while the viewer shows the name of the mapped project class.
- `facts_of` in `final_layers.py` does not leave out retired edits, so the old outline of a merged or split region could reach the final layer. `layer_items` in `reviewed_export.py` does not leave out retired cells, and drops a cell that was only retyped.
- `consensus_items` ignores a reviewer's type on an agreed object, while the final layer takes it.
- `build_final_layer` takes no lock, so a late queue decision could be missing from a layer that is called current. `freeze_dataset_version` reads the task before its lock.
- `build_final_layer`, `annotations.json` and `annotations.geojson` read the queue decisions of the whole task once per slide, which grows with the square of the slides. The dataset zip is built in memory.
- `annotations.geojson` puts all slides in one list, where the id T1 can occur once per slide.
- `csv_text` and `as_class_csv` do not guard a class name that starts with "=", which a spreadsheet reads as a formula.
- The training and validation split goes by slide, so two slides of one case can land on both sides.
- The answer to a submit holds the state of every reviewer, while the states page hides them from a blind reviewer.

## Not done

- `evaluation_documents.py`, `report_template.py`, `report_links.py` and the server code of the KPI page are not read.

## Found on the deployed app after rules 2

Medium. Dice counted every AI region that nobody had settled as wrong. On the deployed app the task "Half done review" showed 0.242, half of the 0.484 of "Submitted review", and tasks without any decision showed 0. The second calculation agreed with the app, because ADR 0084 (evaluation metrics) does not say what an unsettled region does to Dice. Since rules 3 an undecided or unsure region is left out, as in precision and sensitivity. Tests: `test_dice_leaves_out_regions_nobody_has_settled`, and the 552 random tasks agree again. A Dice of a task in which every region is settled as agree or disagree does not change.
