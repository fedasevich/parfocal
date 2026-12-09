# Result: agreement statistics checked against krippendorff, scikit-learn and statsmodels

- Date: 2026-12-09
- Backlog: PILOT-057 (agreement statistics are checked against a reference library)
- Kind: baseline
- Commit: the PILOT-057 commit that adds this file, on top of 982b04a1
- Environment: MacBook on macOS 15.8.1 arm64, Python 3.14.10, numpy 2.5.4, krippendorff 0.9.0, scikit-learn 1.10.0, statsmodels 0.15.0
- Data: fixed synthetic samples written into [test_agreement.py](../../packages/py-common/tests/test_agreement.py) and the worked example with missing data from Krippendorff, K. (2011), "Computing Krippendorff's Alpha-Reliability", University of Pennsylvania, section C. No PHI.

## Question

An outside review on 2026-12-09 said the agreement numbers drop objects only some reviewers rated, use unweighted kappa on ordered certainty answers and give no agreement for opinion forms. Does the engine in [agreement.py](../../packages/py-common/src/parfocal_common/agreement.py) and [evaluation.py](../../packages/py-common/src/parfocal_common/evaluation.py) give the same numbers as the reference libraries on fixed samples, and what was missing?

## Method

1. `uv sync --all-packages` with krippendorff, scikit-learn and statsmodels added to the root `dev` dependency group only. No runtime module imports them.
2. Ran the engine and the reference on the same samples. The samples are twelve nominal decisions of two reviewers (S1), twelve objects with three reviewers where six objects miss one or two ratings (S2), fourteen certainty answers on the 1 to 5 scale from two reviewers (S3), eight objects with three reviewers on the 1 to 5 certainty scale with missing ratings and an unsure answer (S3b), the Krippendorff 2011 worked example with four observers and twelve units with gaps (S4) and opinion form answers across slides and three reviewers with gaps for scale, yes or no and choice questions (S5).
3. The reference calls are `sklearn.metrics.cohen_kappa_score` (with `labels=["1","2","3","4","5"]` and `weights` for S3 and S3b), `statsmodels.stats.inter_rater.fleiss_kappa` after `aggregate_raters`, and `krippendorff.alpha` with `level_of_measurement` set to nominal, ordinal or interval.
4. `uv run pytest packages/py-common/tests/test_agreement.py packages/py-common/tests/test_evaluation.py -q` gave 34 passed. Each test asserts the engine equals the reference within 1e-12 and pins the reference value to six decimals.
5. `uv run pytest -m db apps/api/tests/test_evaluation_api.py apps/api/tests/test_report_links.py apps/api/tests/test_evaluation_paper.py -q` gave 11 passed on local Postgres, which checks the new fields end to end.

## Results

| Sample | Statistic | Parfocal before | Parfocal after | Reference | Library |
|---|---|---|---|---|---|
| S1 | Cohen kappa, nominal | 0.441860465116279 | 0.441860465116279 | 0.4418604651162792 | scikit-learn |
| S2 | Fleiss kappa, 6 fully rated objects of 12 | 0.3793103448275861 | 0.3793103448275861 | 0.3793103448275861 | statsmodels |
| S2 | Krippendorff alpha, nominal, all 12 objects | none | 0.5423728813559322 | 0.5423728813559322 | krippendorff |
| S2 | Krippendorff alpha, nominal, 6 fully rated objects | none | 0.4137931034482758 | 0.4137931034482758 | krippendorff |
| S3 | Cohen kappa on the three counted values | 0.5371900826446282 | 0.5371900826446282 | 0.5371900826446281 | scikit-learn |
| S3 | Cohen kappa, unweighted, raw answers | none | 0.006451612903225778 | 0.006451612903225601 | scikit-learn |
| S3 | Weighted kappa, linear | none | 0.41666666666666663 | 0.41666666666666663 | scikit-learn |
| S3 | Weighted kappa, quadratic | none | 0.6972010178117048 | 0.6972010178117047 | scikit-learn |
| S3 | Krippendorff alpha, ordinal, raw answers | none | 0.7163865546218487 | 0.7163865546218487 | krippendorff |
| S3b | Krippendorff alpha, ordinal, certainty with gaps | none | 0.8576168929110106 | 0.8576168929110106 | krippendorff |
| S4 | Krippendorff alpha, nominal | none | 0.743421052631579 | 0.743421052631579 | krippendorff, published 0.743 |
| S4 | Krippendorff alpha, ordinal | none | 0.8153875037548813 | 0.8153875037548814 | krippendorff, published 0.815 |
| S4 | Krippendorff alpha, interval | none | 0.8491071428571428 | 0.8491071428571428 | krippendorff, published 0.849 |
| S5 | Opinion scale, Krippendorff alpha, ordinal | none | 0.8266666666666667 | 0.8266666666666667 | krippendorff |
| S5 | Opinion yes or no, Krippendorff alpha, nominal | none | 0.4444444444444444 | 0.4444444444444444 | krippendorff |
| S5 | Opinion choice, Krippendorff alpha, nominal | none | 0.7272727272727273 | 0.7272727272727273 | krippendorff |

The existing Fleiss test already reproduced the Fleiss 1971 table used on Wikipedia, 0.20993.

## Interpretation

Where the old engine gave a number, it matched the reference to the last digit or two of a double. The gaps were coverage, not arithmetic. Fleiss kappa needs every reviewer on every object, so on S2 it used only half the objects. Krippendorff alpha uses every object with two or more ratings and is now reported as `krippendorff_alpha`. Certainty answers were only compared after folding into agree, unsure and disagree. The pairwise `weighted_kappa` now uses **quadratic** weights on the 1 to 5 answers, `mean_weighted_kappa` averages the pairs, and `certainty_alpha` is the ordinal alpha over all certainty answers with gaps. Each opinion question now carries `alpha`, ordinal for scale questions, nominal for choice and yes or no questions and empty for text, with one slide as one unit. Cohen kappa now takes its categories from the data instead of the fixed three decision values, which changes nothing for today's decisions.

## Follow-ups

- No ADR. Quadratic weights follow the common choice for ordered clinical scales, and linear weights stay available in the engine.
- TODO: agreement on outline overlap between reviewers is still not measured. It needs a geometry step that pairs each reviewer's outlines first.
- TODO: the web evaluation page and the shared report do not show the new fields yet.
