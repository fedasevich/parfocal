# Picking the stain colors from two cells

- Date: 2026-12-27
- Backlog: PILOT-169 (slides stained differently can be compared)
- Kind: evaluation
- Data: DeepLIIF testing set, 47 fields with 41,428 nuclei, lung and bladder, Ki-67, CC BY 4.0, [Zenodo 4751737](https://zenodo.org/records/4751737). Positive and negative come from immunofluorescence.
- Script: `workers/ml/spike/stain_colour_evaluation.py FOLDER`, 7 seconds on the Mac.
- A person is imitated: one random cell among the brownest 5% gives the brown and one random clearly stained cell of the paler half gives the blue, 40 times per field. No real person picked a cell.

Mean absolute error of the positive share, in points, with the same cutoff on every field:

| Cutoff | Standard colors | Picked colors | Fields where picking is better | Spread between two picks |
|---|---|---|---|---|
| 0.15 | 4.4 | 5.1 | 5 of 47 | 1.0 |
| 0.20 | 3.8 | 3.7 | 18 of 47 | 0.8 |
| 0.25 | 4.2 | 3.5 | 29 of 47 | 0.8 |
| 0.30 | 5.3 | 3.9 | 38 of 47 | 0.7 |

## What follows

- At the start cutoff of 0.20 picking changes almost nothing. It makes the share less dependent on the cutoff, and the best result with it (3.5) is only 0.3 points better than the best without it (3.8).
- The app keeps the standard colors and offers picking in the folded counting options, for slides where blue cells are counted as brown. It does not recommend it.
- These fields come from one source. Slides from different laboratories could differ more, which was not measured (`TODO` with the doctor's slides).
