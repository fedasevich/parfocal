# Result: counting beside the other tasks

- Date: 2026-12-31
- Backlog: PILOT-210 (a counting task looks and works like every other task) and PILOT-213 (the undefined cells open as a list)
- Kind: comparison and benchmark
- Commit: the working tree on top of 04aae2fb
- Environment: the owner's Mac, Chromium of Playwright, the dev server with the fake API
- Data: 300,000 made up cells, 7,444 of them undefined

## Question

What still differs between a review, an annotate task and a counting task, and is there a reason for it? Does the list of undefined cells slow the page? The budget is no block of the page over 100 ms.

## Method

The differences come from reading every place in `apps/web/src` that asks for the kind of a task. The speed comes from `PARFOCAL_COUNT_SPEED=1 playwright test count-speed --workers=1`, run once, which reads the long tasks of the browser after each step.

## Results

These are the same in all three now: Submit in the top bar with its tooltip, the progress ring, the submit dialog, the submitted dialog with the next slide, Pan on H and a plain drag that moves the slide, state buttons at the cell, the list of previews, the dataset page and the read-only link.

| What still differs in counting | Reason |
|---|---|
| The ring counts the undefined cells that got a state by hand | The cutoff already gives every other cell a state |
| Submit never waits for open cells | A cell may stay undefined, ADR 0463 (counting is its own kind of task) |
| The submit dialog has "Cannot be counted" with a reason | A stain can fail, and a review has no such answer |
| The cutoff is always on the panel | It decides most cells, and no other task has one |
| Shift and drag draws a box, and there is a loop | Many cells get one state at a time |
| O held hides the outlines | H is Pan, as in the other tasks |
| No sign-off, evaluation or disagreements | A count has no decisions about objects, and submitting locks it |
| A results page in place of the evaluation | It holds the share and the agreement of people |
| The PDF has the shares and the agreement in place of the evaluation blocks | A count has no decisions, so report templates do not apply |

The longest block of the page in milliseconds, with the cells drawn as dots and as outlines:

| Step | Dots | Outlines |
|---|---|---|
| Set the state of one cell | 59 | 0 |
| Box | 60 | 0 |
| Loop | 54 | 0 |
| Move the cutoff by key | 58 | 0 |
| Open the undefined list | 78 | 72 |
| Scroll the undefined list | 67 | 64 |

## Interpretation

Every step stays under the budget. The list shows 104 previews at first and adds more on scroll, so its cost should not grow with the number of undefined cells. Only this one amount was measured. The time until the pictures of a real slide appear was not measured.

## Follow-ups

None. The PDF report and the image patches were missing when this was first written and were built the same day.
