# Result: tumor region outlines made from the cached tumor maps of four CAMELYON16 test slides

- Date: 2026-11-28
- Backlog: PROTO-224 (a Tumor regions run stores tumor region outlines, not only the heatmap)
- Kind: local measurement, no model and no GPU
- Commit: the PROTO-224 commit (`workers/ml/src/parfocal_ml/tumor_regions.py`, the `map-stored` step of `workers/ml/src/parfocal_ml/tumor_map_job.py`)
- Environment: Mac, the repo's uv venv (Python 3.14), local PostGIS from the `parfocal` compose project for the validity check
- Data: the uint8 grids cached by MLEVAL-005 (the tumor map evaluation) in `~/.cache/parfocal/tumor-maps/<slide>/stored.npy` and the XML outlines in `~/.cache/parfocal/fixtures`, as in [the tumor map evaluation](2026-11-16-tumor-map-evaluation-on-three-test-slides.md)

## Question

Do the tumor regions the tumor map job now stores cover the same cells the evaluation scored, are they all valid PostGIS polygons, and do they overlap the known tumor of `test_065`? The deployed `test_065` run is left to the lead.

## Method

1. Each cached grid is decoded with `decoded` and turned into regions by `tumor_regions` at a cell of 64 level 0 pixels: cells at 0.5 or more, labelled 8-connected by `area_labels`, which is the cut and labelling Dice 0.899 was scored with. The evaluation used no smoothing step, so the outlines follow the cell edges exactly.
2. Every region's EWKT went through `ST_IsValid` and `ST_Area` on the local PostGIS.
3. Overlap with the known tumor uses `tumor_froc.tumor_mask` on the XML outlines at the same 64 px cells. A region counts as overlapping when a called cell inside its bounding box is also a tumor cell. Deposits are 8-connected pieces of that mask, not the grown lesions of the FROC.

## Results

| Slide | Grid | Regions | Holes | Cells in regions | Cells at 0.5 or more | Invalid | Area in cells | Tumor cells | Tumor cells covered | Dice | Deposits | Deposits overlapped | Regions overlapping tumor | Seconds |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| test_065 | 1216 by 840 | 74 | 1 | 703 | 703 | 0 | 703 | 504 | 370 | 0.613 | 4 | 4 | 4 | 0.006 |
| test_013 | 1512 by 3456 | 21 | 2 | 148 | 148 | 0 | 148 | 97 | 52 | 0.424 | 2 | 2 | 3 | 0.023 |
| test_062 | 2112 by 448 | 39 | 0 | 171 | 171 | 0 | 171 | none | none | none | none | none | none | 0.005 |
| test_001 | 1344 by 1400 | 62 | 191 | 22,331 | 22,331 | 0 | 22,331 | 25,822 | 21,865 | 0.908 | 11 | 8 | 22 | 1.22 |

The Dice of each slide equals the evaluation's (0.613, 0.424 and 0.908), so the regions hold exactly the cells the evaluation called tumor.

## Discussion

- Every region is a valid polygon and the regions' area equals the called cells to the cell, also on `test_001` with 191 holes, so `ADD_TUMOR_REGION` drops none of them.
- On `test_065` all four deposits are touched by a region, and the other 70 of its 74 regions touch no tumor cell by the box test above. Those are false alarms of the v1 map, the weakness the evaluation already named. A cell run limited to tumor areas (PROTO-214) will spend time on those.
- Tracing takes at most 1.22 s, on the macro slide, beside a map that takes minutes.

## Follow-ups

- The deployed `test_065` run that stores these regions, read back from the API. TODO, the lead.
- TODO: decide whether regions under a peak cut (the area list uses 0.97) should be left out to drop false alarms. This keeps the Dice cut for now.
