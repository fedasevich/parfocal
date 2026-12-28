# 0463. Counting stained cells is its own kind of task

- Date: 2026-12-27
- Status: Accepted
- Deciders: The owner for the kind of task and the two ways of counting, Claude for the rest after a second opinion from Gemini 4 Carbon
- Backlog: PILOT-172 (counting stained cells is its own type of task) to PILOT-179 (counting has its own tool rail)

## Context

The owner tried the count in the plain viewer and wants viewing to stay viewing. Whoever creates the task chooses whether people count together or each on their own. Gemini 4 Carbon reviewed the first proposal and changed five points of it.

## Decision

1. `count` is the third kind of task beside `review` and `annotate`. It names slides, one finished result set per slide, people, the way of counting (`together` or `own`), a start cutoff, and optionally the regions of interest it stays inside (the existing `only_inside`), because Ki-67 is scored in chosen regions.
2. A count belongs to a task, a slide and, for `own`, a person. The way of counting cannot change once anyone has changed a count.
3. Together: everyone assigned may move the cutoff and mark cells. A save carries the revision, a stale one is refused and the screen loads the newer count and says who changed it. The last mark on a cell wins, and the cell tells who set it.
4. Own: nobody sees another person's numbers, marks or cutoff before every person on that slide has submitted. The creator sees only who has submitted. The first submitted state of each person is kept, and the agreement uses it, so a count that is reopened after the others became visible cannot improve the agreement.
5. Submitting locks the count, for `together` for everyone on that slide. A project owner can reopen it.
6. Undefined cells may remain at submitting. The person is told how many, and the result shows the share with the range it would have if all of them were negative or all positive.
7. The agreement of `own` counts gives the share per person with the spread, and per pair the percentage of the model's cells in the same state and Cohen's kappa over positive, negative and left out. The same two numbers are given again for only the cells that anyone set by hand or that lie within the undefined band, because untouched background cells make every agreement look good.
8. Added, merged and reshaped cells belong to the count and never change the result of the model. A new cell gets positive or negative from the person when it is made, so it counts at once. The server measures its darkness afterwards for the record.
9. The plain viewer shows counts read only and offers to create a counting task. Counts made there before stay readable. While a person has an unsubmitted `own` count on a slide, the viewer shows them no other count of that slide.

10. A person can submit a slide as not countable with a reason, such as a failed stain or no tumor. It then has no share and stays out of the agreement.
11. While walking the undefined cells, setting a state moves on to the next one. For a selection made by click, box or loop it does not move. Holding a key hides all outlines.
12. Outlines are thin and lie outside the nucleus. A cell set by hand differs by the form of its line, not only by colour. The share is always shown with its number of counted cells.

## Consequences

- Kept against the advice of the review: two people in one shared count, and adding, merging and reshaping cells. The owner asked for both.

- Rejected: a lease that lets one person edit at a time. It is safer, but two doctors rarely sit on one slide at the same moment and it adds a state that can hang. The revision check is enough.
- Rejected: forbidding undefined cells at submitting. It would force guesses at the boundary. The range shows what they could change.
- Left out of the first version: painting states with a held key, dividing undefined cells between people, and ICC over many slides.
