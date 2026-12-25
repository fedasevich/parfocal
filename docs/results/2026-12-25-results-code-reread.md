# The code behind the results, reread line by line, part 1

- Date: 2026-12-25
- Task: PILOT-126 (the code behind the results is reread line by line for wrong numbers)
- State: part 1 is read and its shown faults are fixed, with four of the suspicions. The random comparison script and the speed measurement of a large task were not made.

## Files read

`packages/py-common/src/parfocal_common/evaluation.py` (816 lines), and in `apps/api/src/parfocal_api`: `evaluation.py` (634), `evaluation_versions.py` (602), `evaluation_rescores.py` (338), `evaluation_past_versions.py` (176), `evaluation_snapshot.py` (41), `evaluation_report.py` (420), `evaluation_paper.py` (1,155), `evaluation_paper_inputs.py` (87), `slide_result_stats.py` (356), `task_timing.py` (119).

Read without their import blocks, and without the helpers at the top: `review_decisions.py` (640, from line 60), `review_decision_batches.py` (391, from line 50), `disagreements.py` (1,181, from line 215), `disagreement_queue.py` (970, from line 60), `adjudications.py` (644, from line 60).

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

## Suspicions not shown

These come from reading only. No case was run.

- The adjudication screen has places for reviewers A and B only, so a third reviewer's answer is dropped.
- While a new version is open, the report header may still say the last version is signed, over live numbers.
- A re-score covers the chosen slides, and the original numbers beside it cover all slides of the task.
- The report always says "blind reviewers", also when the task is not blind.
- A single queue decision builds the whole queue several times, `region_areas` runs one query per slide and class, and re-score compares every pair of cells. Not measured.

## Numbers and their checks

| Number | Check in this part |
|---|---|
| Precision, sensitivity, F1, Cohen's kappa, Krippendorff's alpha, Wilson intervals, Dice, cell agreement, reasons | Formulas read against the textbook form and found right. The existing hand-computed task in `test_evaluation_api.py` covers them and was not rerun here. |
| Fleiss' kappa, weighted kappa, bootstrap intervals over slides | Formulas read and found right. No second computation. |
| Kappa with one category used | Read: it gives no value, not 0 or 1. |
| Counts after a reopened slide, a hand-over, added cells, region Dice, review time | Small cases by hand in `test_results_reread.py`, right after the fixes above. |

## Not done

- The independent script over a few hundred random tasks.
- The measurement with 200 slides and 100,000 decisions.
- Hand cases for unsure answers, skips, a blind first read, a second evaluation version and a cleared decision.
- The first lines of the five files named above.
