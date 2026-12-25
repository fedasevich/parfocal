# XXXX. A merge or a split that not every reviewer made is a disagreement

- Date: 2026-12-25
- Status: Accepted
- Deciders: Claude
- Backlog: PILOT-126 (the code behind the results is reread line by line for wrong numbers)

## Context

[ADR 0412](0412-outlines-differ-below-a-per-task-overlap-of-reviewers-redraws.md) (outlines differ below a per task overlap) compares redrawn outlines. When one reviewer merged or split regions and the others did not, nobody was asked, and the final layer took the merge as if everyone had made it.

## Options considered

- Compare the outlines by overlap, like a redraw. A small region that is swallowed by a large one changes the overlap little, so it would vanish without a question.
- Queue every region that was touched. One merge of three regions would ask three questions with one answer.
- Queue the region that keeps the number, once, when the reviewers grouped it differently.

## Decision

- When every reviewer of a slide has submitted, a region is in the queue if they merged different regions into it, or split it into different parts. The overlap does not matter. The same change by everyone, or by the only reviewer, is no question.
- A merge asks one question, about the region that keeps the number. The reason stays `outlines-differ`, and `regrouped` says who merged or split what. The adjudicator sees letters.
- The settled outline decides about the swallowed regions. With the merged outline they are part of it. With the AI's outline, `{"ai": true}` on the two outline routes, they stay regions of their own.
- A region that is itself swallowed no longer swallows others.
- Counting rules are 4, because a stored queue decision on such a region now counts.

## Consequences

- The final layer, Dice and the consensus files need no rule of their own. They follow the outline of the region that keeps the number.
- A task that was signed before can show such a region as open in its queue. Its signed numbers do not move.
- A split still cannot be settled. The queue says so, and the final layer and the consensus files keep the region whole, as [ADR 0415](0415-a-review-tasks-final-layer-is-an-append-only-snapshot-per-slide.md) (the final layer is a snapshot per slide) says. A task with one reviewer keeps it whole without a question.
- To settle splits, `disagreement_decisions` needs a column for the reviewer whose parts win, the final layer needs entries with a `split` suffix and their own `feature_id`, and the dataset, the patches, the consensus files and Dice have to read them. That is more than a day of work.
