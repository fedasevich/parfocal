# Result: one evaluation report exported as PDF, Word and web page with intervals and review time

- Date: 2026-12-10
- Backlog: PILOT-054 (the evaluation report is ready for a paper)
- Kind: engineering check
- Commit: the PILOT-054 commit on this branch (`packages/py-common/src/parfocal_common/agreement.py`, `apps/api/src/parfocal_api/evaluation_documents.py`)
- Environment: the owner's Mac, Python 3.14, local Postgres and a local MinIO, no cloud
- Data: the synthetic scenario of `apps/api/tests/test_evaluation_exports.py` (one slide, two reviewers, four objects, no real slides, no PHI). Review time was set by moving every decision's creation time 14 minutes before its submission.

## Question

Does the exported report carry a 95% interval on every proportion, a slide bootstrap interval where there are enough slides, and a recorded review time, in all three paper formats?

## Method

1. The engine computes Wilson intervals for every proportion, and bootstrap intervals over slides for kappa, alpha, Fleiss kappa, F1 and Dice with 2000 resamples and seed 42.
2. The engine tests compare each interval with a reference computation (statsmodels `proportion_confint` with the Wilson method, and a scikit-learn plus numpy resample loop with the same seed) to 1e-12.
3. `test_every_listed_format_downloads_with_intervals_f1_and_recorded_review_time` downloads every format in the report's download list and checks the text of the PDF, the Word file and the web page.
4. One report was dumped from the same scenario to read the values below.

## Result

| Value in the exported report | PDF, Word and web page |
|---|---|
| Sensitivity, regions | 0.50 with 0.09 to 0.91 |
| Precision, regions | 0.50 with 0.09 to 0.91 |
| F1, regions | 0.50 |
| Dice, regions | 0.00 |
| Cells agreed | 0% with 0% to 66% |
| Review time of the slide | 14 min |

The Wilson value for 1 of 2 is 0.0945 to 0.9055 in the engine test, which is the 0.09 to 0.91 above. The report prints no bootstrap interval for F1 here because the scenario has one slide and a bootstrap needs at least two. The engine tests cover the bootstrap on a fixed multi-slide sample.

## What it means

All three formats print the same numbers and the same stated method line (2000 resamples, seed 42). With one slide the report shows only the Wilson intervals, as intended. The bootstrap intervals are verified in the engine tests, not in this exported report.

## Caveats

- One synthetic slide is a plumbing check, not an evaluation of a model.
- The Word file was read with python-docx and the web page as text. Neither was opened in Word or a browser for layout.
