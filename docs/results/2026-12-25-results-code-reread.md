# The code behind the results, reread line by line, part 1

- Date: 2026-12-25
- Task: PILOT-126 (the code behind the results is reread line by line for wrong numbers)
- State: part 1 is read, but not finished. Four serious faults are fixed. Five shown faults are still open, and the random comparison script and the speed measurement were not made.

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

`rulings_in_force` in `disagreements.py` is the one rule. The evaluation, the final layer and the consensus export use it, and the queue follows it by its own list. A queue decision and its settled outline count while every reviewer has submitted the slide and the object still belongs in the queue. When the reviewers come to agree, the decision is kept but does not count. When they disagree again it counts again, and the queue shows it as decided, where the owner can change or clear it. This follows ADR 0413 (the settled outline is a copy on the queue decision), where a decision is about the object and survives later changes by reviewers.

In the test case true positives go from 1 to 2 and false positives from 1 to 0. The change can go in either direction, towards what the reviewers agreed on. While a slide is reopened, an object the reviewers differ on counts as undecided until the slide is submitted again.

### A decision, a submit and a sign-off wait for each other

`review_locks.py` locks the task row first and the reviewer's assignment row second. A reviewer's answers, corrections, skips and opinion share both rows. Submit and reopen share the task and take the assignment alone. Queue decisions share the task. Sign-off, reopening a task, a new version, hand-over, deactivation, withdrawal and changing the task settings take the task alone. The state is read after the lock.

No formula changes. An answer that arrives during a submit or a sign-off is now refused with 409 instead of being saved after it.

The time of one decision was measured with the locks on and off in turns in the same test, 600 decisions each, on the owner's Mac with other work running.

| Run | Middle before | Middle after | 95th value before | 95th value after |
|---|---|---|---|---|
| 1 | 9.46 ms | 9.71 ms | 12.74 ms | 13.61 ms |
| 2 | 7.99 ms | 8.25 ms | 12.83 ms | 12.79 ms |

### Signed versions

TODO: the test that signs before a change of rule and reads the same numbers afterwards is not written, and it is not checked how a person sees that a newer version is counted by newer rules.

## Shown and not fixed

Each has a test marked as a strict expected failure in `apps/api/tests/test_results_reread.py`, so the mark must go when the fix lands. Run them with `--runxfail` to see the wrong number.

| Severity | Place | Fault | Wrong and right number in the test |
|---|---|---|---|
| Medium | `ai_objects`, `decision_counts`, `opinion_summaries` in `evaluation.py` | A reviewer who handed the slide over still counts in the evaluation but not in the queue, so an object can be undecided with nothing to settle. | 1 true positive and 1 undecided, should be 2 and 0 |
| Medium | `region_areas` in `evaluation.py` | AI regions outside the task's scope count against Dice, so a task about cells reports a region Dice of 0. | A Dice row, should be none |
| Medium | `AREAS` in `evaluation.py` | Dice takes the earliest redraw and ignores the settled outline, which the consensus export uses ([ADR 0413](../adr/0413-the-settled-outline-is-a-copy-on-the-queue-decision.md), the settled outline is a copy on the queue decision). | 0.40, should be 0.22 |
| Medium | `CELL_PIXELS` in `evaluation.py` | Cells added by two reviewers match within 16 pixels on every slide. [ADR 0071](../adr/0071-object-id-grammar.md) (object ID grammar) asks for 4 µm, and 16 pixels only without a scale. | At 0.5 µm per pixel 1 missed cell, should be 2 |
| Medium | `slide_durations_of` in `evaluation_report.py` | Review time runs to the last change of a decision, also after submit, such as a recount. It is also the time from first to last action, with pauses inside. | 60 minutes, should be 1 minute |

## Suspicions not shown

These come from reading only. No case was run.

- The headline "Dice, regions" and the comparison table take the first class only, in slide ID order. ADR 0084 (evaluation metrics) asks for the mean over slides. With two region classes the number is one class.
- `summarise` gives a scale question a mean but no counts, and the opinion block reads only the counts of the first question. The default first question is a scale, so the report may say "No reviewer answered the opinion form."
- `retyped_to` uses only the reviewers' classes. A class picked by the adjudicator, or a kept type, may not reach the false negatives or the cell type table.
- `slide_result_stats.py` ignores queue decisions, and its "cells agree" is a share of decisions, while the report's "Cells agreed" is a share of cells.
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
| Counts after a reopened slide, a hand-over, added cells, region Dice, review time | Small cases by hand in `test_results_reread.py`, wrong as listed above. |

## Not done

- The independent script over a few hundred random tasks.
- The measurement with 200 slides and 100,000 decisions.
- Hand cases for unsure answers, skips, a blind first read, a second evaluation version and a cleared decision.
- The first lines of the five files named above.
