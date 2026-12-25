# 0458. Counting rules have a number and a signed evaluation never moves

- Date: 2026-12-25
- Status: Accepted
- Deciders: Claude
- Backlog: PILOT-126 (the code behind the results is reread line by line for wrong numbers)

## Context

The reread changed how several numbers of the evaluation are counted. The page of a signed task counted its numbers again on every read, so a new rule would have changed a signed result without anyone seeing why.

## Options considered

- Count again and leave signed tasks to move. This breaks the promise of a signature.
- Keep the code of every older rule. This is exact, but every later change has to carry all the old ones.
- Show the stored numbers of a signed version, and give the rules a number.

## Decision

- `Evaluation.rules` holds the number of the counting rules. A stored evaluation without it is rules 1. `COUNTING_RULES` is raised with every change that moves a number.
- A signed task shows its stored evaluation until the owner changes something after sign-off or starts a new version. Then the numbers are counted by the current rules.
- A queue decision and its settled outline count exactly while the queue shows the object. They are kept when the reviewers come to agree and count again when they disagree again.
- Objects that reviewers added are matched one to one, best match first, and two objects of one reviewer never become one. Dice takes the first outline of each.
- Since rules 3, Dice leaves out every AI region that is undecided or whose consensus is unsure, as precision and sensitivity do. A slide with none settled and nothing added has no Dice.
- Since rules 4, a region that not every reviewer merged or split the same way is in the queue, so a decision on it counts. Dice moves only when such a region has a stored queue decision.
- Since rules 5, the parts of a split are the outline of a region, each under its own class in Dice, and a region swallowed by a merge is not counted twice ([ADR XXXX](XXXX-a-split-region-is-its-parts.md), a split region is its parts).
- Fleiss' kappa takes the objects with the most ratings, at least three, and the raters may differ between objects.
- Every write that can change a number locks the task first and the assignment second, through `review_locks.py`.

## Consequences

- Two versions of one task can differ because of the rules alone. The note under the numbers names the rules of each.
- A new place that reads queue decisions uses `rulings_in_force`, and one that reads answers uses `answers_in_force`.
