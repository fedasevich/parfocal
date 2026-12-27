# Stain darkness per nucleus against marker truth

- Date: 2026-12-27
- Backlog: PILOT-164 (every cell knows how dark its stain is)
- Kind: evaluation
- Data: DeepLIIF validation set (91 images, 11,139 nuclei) and testing set (598 images, 41,428 nuclei), lung and bladder, Ki-67, CC BY 4.0, [Zenodo 4751737](https://zenodo.org/records/4751737). Positive and negative come from immunofluorescence of the same section, not from a person looking at brown. The set is not in InstanSeg's training list.
- Script: `workers/ml/spike/stain_evaluation.py --choose-on VALIDATION --test-on TESTING`, on the Mac's processor. InstanSeg `brightfield_nuclei` v0.1.1 at 0.5 µm per pixel, images halved from 512 pixels. DeepLIIF's pixel size was taken as 0.25 µm, which its record does not state (`TODO`).
- White is fixed at 240, stain colours are the usual hematoxylin and DAB values.

## Which number describes a nucleus

Area under the curve for telling positive from negative on the true outlines, at the resolution the model uses.

| Measure | Validation | Testing |
|---|---|---|
| Mean over the nucleus | 0.988 | 0.941 |
| 85th percentile | 0.989 | 0.944 |
| Mean of the brownest 15% | 0.988 | 0.947 |

The three are within 0.007 of each other, and the mean gave the smallest error of the positive share in both sets. Halving the resolution changed the area by at most 0.001.

## Does the detector find both kinds

| Nuclei found, centre inside a found cell | Validation | Testing |
|---|---|---|
| Positive | 79% | 83% |
| Negative | 77% | 73% |

On the testing set the uneven misses alone lift the true share from 16.7% to 18.5%.

## Does one cutoff fit every slide

No. The cutoff chosen on the validation set (0.08) gave 27.2% on the testing set, where the truth is 16.7%.

With the cutoff that leaves the fewest nuclei wrong, chosen with the truth at hand for each group:

| One cutoff per | Groups | Mean error of the share | Mean absolute error | 95th percentile | Cutoffs, 5th to 95th percentile |
|---|---|---|---|---|---|
| Image | 598 | +3.6 points | 5.2 points | 14.1 points | 0.075 to 0.385 |
| Field | 47 | +2.3 points | 3.6 points | 8.0 points | 0.116 to 0.364 |
| Tissue | 2 | +2.0 points | 2.0 points | 2.3 points | 0.164 to 0.246 |
| Everything | 1 | +2.1 points | 2.1 points | 2.1 points | 0.21 |

This is a best case, because a person does not know the truth when they choose.

## Undefined cells are not an error bar

With a band of 0.03 on both sides of the cutoff, the true share lay between "all undefined are negative" and "all undefined are positive" for 15% of the fields. Only 20% of the wrong nuclei were in the band.

## What follows

- The app stores the mean per nucleus and nothing finer.
- A cutoff belongs to a slide and a person has to look at it. The app starts at 0.2 and says it is a start value.
- The app counts undefined cells on their own and never shows them as the uncertainty of the share.
- The share carries a note that missed nuclei can move it by about two points on this data.
