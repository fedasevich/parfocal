# XXXX. A split region is its parts

- Date: 2026-12-25
- Status: Accepted
- Deciders: Claude
- Backlog: PILOT-128 (a region that a reviewer split stays split in every result)

## Context

[ADR 0460](0460-a-merge-or-split-not-everyone-made-is-a-disagreement.md) (a merge or split not everyone made is a disagreement) asked about a split but could not settle it. The final layer, the dataset, the patches, the consensus files and Dice kept the region whole.

## Options considered

- Store only the reviewer whose parts win and read the parts live. One small column, but a part redrawn after a reopening would change an answer nobody saw again.
- Rows of their own for the settled parts, with a decision each. Reviewers never judged the parts, so there is nothing to store in them.
- Copy the parts into the ruling, as a settled outline is copied already.

## Decision

- A split is a redraw into several outlines. Wherever a reviewer's redraw is the outline of a region, a reviewer's parts are too. A settled answer of the queue comes first. Without one, the earliest redraw or split counts, by when that reviewer first changed the region. After a queue decision only reviewers who agreed with the AI are looked at.
- `outlines_in_force.py` owns this rule. The slide page, the final layer, the dataset, the patches, the consensus files and Dice read it there.
- Migration 0186 adds `disagreement_decisions.outline_parts`, a copy of the winner's parts with their classes. `outline` holds their union.
- Splits are the same when they have as many live parts, and the parts pair up one to one, best overlap first, with the same class and at least the task's outline overlap. The letters of the parts do not matter. A reviewer who did not split has one part, the whole region. Anything else is a question in the queue, even when all reviewers agree with the AI.
- The queue and the adjudicator pick one reviewer's parts, the AI's whole region or a new outline.
- The decision stays on the parent, because that is what reviewers judged. Agree keeps the parts. Disagree or unsure drops them with the parent. A disagree that names a class keeps them, as it keeps a redraw. The parent counts as one object in precision, sensitivity and kappa.
- A part keeps its own class. A part without one takes the class the parent ends with.
- Dice counts a part under its own class, and under the AI's class of the parent when it has none. Every other agreed region stays under the AI's class, as before. A region or part swallowed by a merge in force is not counted a second time.
- The final layer has one entry for the parent with the state `split`, and one entry for each part with `split` as its letters. The `feature_id` is made from the task, the slide and the name, such as T1a, so it never changes between builds.
- Counting rules are 5.

## What happens after a split

- A redrawn part counts with its new outline.
- A deleted part is left out. When every part is deleted, the split counts as a delete, which decides nothing, and the region is whole.
- A part merged into another region follows that region. It is swallowed while the merge is in force, and stays a part of its own when the queue keeps the regions apart.
- Undoing the split makes the region whole.
- After a reopening the settled copy stays until the queue settles again or the object leaves the queue.
- Signed numbers do not move. A final layer built before this and touched by a split or merge must be built again before the next export.

## Consequences

- A queue decision without a picked outline takes the earliest agreeing reviewer's parts, exactly as it takes a redraw or a merge.
- Going back to the AI's outline never swallows a region, also when the owner who picks it is a reviewer who merged.
- Two reviewers who cut a region along different lines are now asked, which was missed before because only the names of the parts were compared.
