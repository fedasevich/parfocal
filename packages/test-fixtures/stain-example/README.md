# The stained cell example

`Ki67-fields.tiff` is the slide of the seeded project "Counting Ki-67 cells". It shows 36 real fields of lung and bladder tissue, stained for Ki-67 with DAB and hematoxylin, side by side on one sheet. The fields come from the testing set of DeepLIIF by Parmida Ghahremani and others, https://doi.org/10.5281/zenodo.4751737, licensed CC BY 4.0. The fields were placed on a white sheet and stored as a pyramid of JPEG tiles, and nothing else was changed.

The fields were chosen for clear staining, by the rule in `scripts/make_stain_example.py`, so the example teaches the steps and does not measure how accurate the count is. The [result file](../../../docs/results/2026-12-27-stain-darkness-against-marker-truth.md) does that on all fields.

DeepLIIF states no pixel size. 0.25 µm per pixel is an assumption for its 40x scans, so the areas of this example are approximate.

`ki67-fields-tiff/cells.geojson` holds the 1,993 nuclei that InstanSeg v0.1.1 found. `run.json` names the fields and gives the nuclei the dataset marks: 384 positive and 1,983 negative, a share of 16.2%. A person who sets the cutoff well should land near it. The start value of 0.20 gives 19.9%.
