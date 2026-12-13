# Result: one full PathoSAM + HoVer-NeXt run on test_001 took 2.86 hours and cost 2.86 dollars on one L4, and found 1,224,058 typed cells

- Date: 2026-12-13
- Backlog: PROTO-215 (one full whole slide nucleus run measured on an L4)
- Kind: benchmark, one run
- Commit: the PROTO-215 commit that adds this file and `workers/ml/spike/nuclei_full_run.py`
- Environment: Modal environment `dev`, ephemeral app `parfocal-spike-nuclei-full-run` (`ap-zqjByFBl1BMBG7ButeiKGn`, task `ta-01M9R14MT9332XFA25XK6BC52R`), region `us-central`. One NVIDIA L4 (driver 620.70.06, 23,034 MiB), 4 CPU cores requested, memory limits of the `detector_best` pool. The image is the pool's own `pool_image()`. The PathoSAM encoder, the full AIS decoder and the HoVer-NeXt PanNuke typer all ran on `CUDAExecutionProvider`
- Data: CAMELYON16 `test_001.tif` (CC0), 86,016 by 89,600 px at 0.226321 um per pixel, checked against its SHA-256 `eda774b4...`. No PHI

## Question

What does one whole slide nucleus run really take on an L4, with the typer on, and are the cells good enough for the showcase seed? PROTO-211 (the run says what it makes and how long it takes) shows a projection, and the 2026-11-16 L4 result projected 2.56 hours for the detector alone from 8 tiles.

## Method

```
PARFOCAL_ENV_FILE=<root>/.env uv run --package parfocal-ml modal run -e dev \
  workers/ml/spike/nuclei_full_run.py --out full_run.json
```

One call, run once, never repeated. The function downloads the slide from R2, plans tiles over the tissue mask exactly as the nucleus run job does (Best tier, 0.25 um per pixel, tiles of 1,697 slide px with a 66 px halo), and runs the job's own pieces: `PathoSamDetector` with `ScaledReader`, wrapped in `TypingDetector` with `OnnxTyper`, through `run_tiles` in raster order with no look-ahead, as `nuclei_run_worker` calls it. Every tile's chunk bytes were kept and written as a tar to R2 at `fixtures/model-results/test_001-nuclei-run.tar`, with a checkpoint every 200 tiles. The stop rule was an internal deadline of 5 hours (about 3.7 dollars of L4 time), which did not fire. The spend came from `modal billing report --for today --json -r h --show-resources`, filtered to the app.

## Results

| Measure | Value |
| --- | ---: |
| Tiles planned and done | 1,149 of 1,149 |
| Download of the slide from R2 | 17.4 s |
| Tile loop (detect and type) | 10,279 s |
| Wall time inside the function | 10,308 s, 2.86 hours |
| Time per tile, mean | 8.95 s |
| GPU seconds (the container held one L4 for its whole wall time) | 10,308 s |
| Cells stored after ownership | 1,224,058, all typed |
| Cells per mm2 of tissue (61.27 mm2) | about 20,000 |
| Chunk bytes, 1,149 chunks | 104,918,323 |
| Tar bytes in R2 | 105,809,920 |
| Same tar gzipped | 103,756,528 |

Spend from Modal's own billing readout for the app:

| Resource | Dollars |
| --- | ---: |
| L4 | 2.1208 |
| CPU | 0.5422 |
| Memory | 0.1834 |
| Network egress | 0.0150 |
| Total | 2.8614 |

The L4 line alone matches 10,308 s at 0.74 dollars an hour. The total is 0.46 dollars above the 2.40 dollars the owner approved (decision 185) and well under the 5 dollar stop. Waiting for L4 capacity before the container started was not billed and is not in the wall time.

Checks on the cells, decoded from the stored chunks:

| Check | Value |
| --- | --- |
| Cells outside the slide | 0 |
| Cells with four class probabilities | 1,224,058 of 1,224,058 |
| Tumor, Stroma, Immune, Other | 124,887, 191,598, 868,778, 38,795 (10.2, 15.7, 71.0, 3.2 percent) |
| Median nucleus width | 4.2 um |
| Median outline points | 16 |

## Interpretation

- The projection of 2.56 hours for the detector alone was low. The measured run, typer included, took 2.86 hours, 12 percent more. Tiles got slower as the tissue got denser (7.3 s per tile over the first 100, 9.3 s over the first 200, 8.95 s over all).
- A whole slide run of test_001 costs about 2.86 dollars on dev billing, which is 9.5 percent of the 30 dollar month. The CPU and memory lines are 25 percent of the bill, because the run holds 4 cores for almost three hours.
- The cell numbers look like a lymph node with a metastasis, which test_001 is: mostly lymphocyte sized immune cells. No crop was opened as an image. The check was by number only.
- Not measured: the same run on a T4 at 0.33 um per pixel, and the real chunk writes to the result store through the API.

## Where the cells live and why they are not in git

The tar of 1,149 chunks is 105.8 MB and does not compress (gzip saves 2 percent), because the chunk format already packs its arrays. That is above GitHub's 100 MB file limit and six times the whole `packages/test-fixtures` folder (17 MB). So the cells are not committed and the showcase seed does not import them yet. They live in the dev bucket at `fixtures/model-results/test_001-nuclei-run.tar`, next to the original `fixtures/test_001.tif` the seed already reads from, and each chunk in it reads with `parfocal_common.chunk_store.chunk_of` and `cells_in`. Seeding all 1,224,058 cells would also need a slide row for test_001, which no seed has today.
