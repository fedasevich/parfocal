# Result: sample cells on a calibrated slide

- Date: 2026-11-29
- Backlog: PROTO-228 (cell images show in a sample cell review, and a missing one never shows a broken image)
- Kind: baseline
- Commit: the PROTO-228 commit on top of fad264de
- Environment: MacBook, macOS 15, Python 3.14, OpenSlide through the ingest worker's PatchService, CPU only
- Data: CMU-1-JP2K-33005.svs and CMU-1.tiff from the `viewer` fixture group, and the bundled InstanSeg cells in `packages/test-fixtures/model-results`

## Question

Do the 40 sample cells land on nuclei once they move from CMU-1.tiff (no pixel size) to CMU-1-JP2K-33005.svs (0.499 micrometres a pixel), and does the cutter's new fixed box cut crops for the 40 cells already seeded on CMU-1.tiff, so the backfill can repair existing sample projects?

## Method

The cells are not copied from CMU-1.tiff. CMU-1-JP2K-33005.svs has its own InstanSeg run (3,982 cells in the box 27520 to 29568 by 4160 to 6208). A grid search over centres in that box picked the one whose 40 nearest cells have the most even class mix, (28900, 5700). Each cell's 24 micrometre crop was cut with `PatchService.patch` at 64 pixels, and the mean grey of the central 8 by 8 pixels was compared with the mean of the whole crop and with the centre of a crop moved 40 level 0 pixels (20 micrometres) away. A contact sheet of the 40 crops with a cross at each centre was checked by eye.

For the old cells, the 40 centres from the committed `sample_results.json` on CMU-1.tiff were cut with `cut_from`, which now assumes 0.5 micrometres a pixel (a 48 pixel box) when a slide has none.

## Results

| Slide | Cells | Crops cut | Mean centre grey | Mean crop grey | Moved centre grey | Centre darker than crop |
| --- | --- | --- | --- | --- | --- | --- |
| CMU-1-JP2K-33005.svs, centre (28900, 5700) | 40 | 40 | 86.9 | 150.5 | 163.0 | 40 of 40 |
| CMU-1.tiff, old sample cells, 48 pixel box | 40 | 40 | 69.8 | 136.8 | not measured | 40 of 40 |

Class mix of the new 40 cells: Tumor 12, Stroma 11, Immune 9, Other 8. The old mix on CMU-1.tiff was Immune 13, Tumor 12, Stroma 11, Other 4.

## Interpretation

Every new sample cell sits on a nucleus, since hematoxylin makes a nucleus centre darker than its surroundings and a 20 micrometre shift loses that. Before this change the cutter refused CMU-1.tiff, and it now cuts all 40 old cells, so the cell-crops backfill fills the sample projects already seeded there.

## Follow-ups

None.
