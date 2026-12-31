# 0464. A submitted count feeds datasets and shared reports

- Date: 2026-12-31
- Status: Accepted
- Deciders: The owner for the goal, Claude for the rules
- Backlog: PILOT-214 (a finished count reaches the reports, the datasets and everything else a task feeds), PILOT-219 (a count has a PDF report) and PILOT-220 (patches can be cut from a count)
- Changes: ADR 0463 (counting is its own kind of task) kept counts apart from datasets and report links

## Decision

1. A slide of a counting task enters a dataset once everyone on it has submitted. Submitting takes the place of the sign-off. A count that is opened again leaves the dataset until it is submitted again, and frozen versions stay as they were.
2. The classes are Positive and Negative, with fixed IDs that are the same in every project. The three grades of positive all count as Positive.
3. A cell of the model keeps its outline and has the origin `ai-confirmed`. A merged or reshaped cell has its corrected outline and the origin `ai-edited`. An added cell has the origin `human`.
4. Undefined cells are left out and counted as unsure. Cells left out of the count, cells outside the chosen regions and slides that cannot be counted do not enter.
5. When people count alone, a cell gets the state that more than half of them gave it, and any other cell is left out as unsure. Outlines drawn by one person enter only when that person counts the slide alone, because two people rarely draw the same outline.
6. A shared link of a counting task shows the submitted numbers of each slide. Slides are numbered and people are letters. A slide where someone has not submitted is only counted as open, so the link never breaks the blinding.

7. The PDF shows names, as the results page does, and only people who see the whole task open it. When people count alone it has the numbers each of them submitted first, and a slide where someone has not submitted has no numbers.
8. Someone whose own count of a slide is still open gets no numbers of that slide in the PDF, and starts or downloads no patches of a count that includes it.

## What each output gives for a count

| Output | A count |
|---|---|
| Dataset, frozen versions, dataset zip | Yes, by the rules above |
| Shared link | Yes, the numbers per slide |
| Results page and CSV | Yes, as before |
| Team, activity and notifications | Yes, as before |
| Sign-off | No, submitting locks the count |
| Evaluation of the model, disagreements, adjudication | No, a count has no decisions about objects. The results page has the agreement |
| PDF report | Yes, the numbers of the results page |
| Patch exports | Yes, the cells and classes of the dataset |
| Word and HTML report, decisions and objects as CSV | No, they hold decisions about objects |

## Rejected

- Taking the count of one chosen person when people count alone. It is simpler, but the choice would decide the training data unseen.
- Putting undefined cells in as a third class. A model would learn the doubt at the cutoff as if it were a kind of cell.
