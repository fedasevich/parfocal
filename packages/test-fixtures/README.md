# Test fixtures

Slides for tests. Large public slides are downloaded into a cache with checksums, and tiny synthetic slides are committed in `synthetic/`. Every fixture is listed in [fixtures.json](fixtures.json) with its SHA-256 and size.

## Fetching

```
pnpm fixtures                 # the small group, about 6 MB, which CI fetches
pnpm fixtures formats         # one slide per POC-supported format, about 2.4 GB
pnpm fixtures viewer          # the slides the browser golden images open, about 514 MB
pnpm fixtures camelyon big    # several groups at once
pnpm fixtures all             # everything, about 25 GB
```

| Group | Contents |
|---|---|
| `small` | `CMU-1-Small-Region.svs`, the MIRAX `CMU-1-Saved-1_16.zip` and the CAMELYON16 annotation XML for `tumor_009` and `test_001`. The `db` CI job fetches and caches it for the upload to ready test of INGEST-017 (publish step and slide status) |
| `formats` | One OpenSlide test slide per format the POC read: Aperio SVS (JPEG and JPEG 2000), generic TIFF, NDPI, Leica SCN, Ventana BIF, DICOM, Huron, Argos, Philips TIFF and Zeiss CZI |
| `viewer` | The slides the browser golden images open, `CMU-1.svs`, `CMU-1-JP2K-33005.svs` and `CMU-1.tiff` (about 514 MB), which the `browser` CI job fetches and caches |
| `big` | Whole scanned slides at native magnification, 0.3 to 3.9 GB each |
| `huge` | `Hamamatsu-1.ndpi`, 6.9 GB |
| `camelyon` | CAMELYON16 `tumor_009.tif` (a training slide), `test_001.tif` and both annotation XML files |
| `fluorescence` | `Orion-kidney-XT375.ome.tif`, a kidney section with 22 named 16-bit stains from a RareCyte Orion scanner, 682 MB. From the dataset [Multiplex Immunofluorescence Whole-Slide Imaging of Porcine Kidney Xenografts in Nonhuman Primates](https://doi.org/10.5281/zenodo.19355873) by Jia-Yun Chen and Sandro Santagata, licensed CC BY 4.0, unchanged. Never fetched in CI |
| `tumor-eval` | The CAMELYON16 test slides the tumor map evaluation of MLEVAL-005 runs on, about 3.3 GB: `test_001` (large deposits), `test_065` and `test_013` (only small deposits) with their outlines, and `test_062` (no metastases). Never fetched in CI |

Files land in `~/.cache/parfocal/fixtures`, or `$XDG_CACHE_HOME/parfocal/fixtures`, or `$PARFOCAL_FIXTURES_DIR` when set. Downloads go to a `.part` file first, resume with range requests after a dropped connection and are renamed only after the SHA-256 matches. A `.sha256` file next to each fixture records that it was verified, so later runs skip hashing. Run the command again to resume anything that failed.

To use slides that are already on disk, set `PARFOCAL_FIXTURES_LOCAL` in the root `.env` to one or more folders separated by `:`. A file there with the right size and SHA-256 is symlinked into the cache instead of downloaded, and the command prints `linked`. A copy that fails the check is skipped and the file is downloaded.

To download from the shared copy in R2 instead of the upstream sites, set `PARFOCAL_FIXTURES_R2_ENDPOINT` to the account's EU S3 endpoint `https://<account>.eu.r2.cloudflarestorage.com` and `PARFOCAL_FIXTURES_R2_ACCESS_KEY_ID` and `PARFOCAL_FIXTURES_R2_SECRET_ACCESS_KEY` to the read-only fixtures key, the `fixtures_eu_access_key_id` and `fixtures_eu_secret_access_key` outputs of `infra/tofu/tofu.sh dev`. Each file is fetched from `parfocal-dev-eu/fixtures/` first and from its upstream URL when R2 refuses.

The sources are the [OpenSlide test data](https://openslide.cs.cmu.edu/download/openslide-testdata/), whose `index.json` publishes a SHA-256 per file, and the [CAMELYON16 bucket](https://camelyon-dataset.s3.amazonaws.com/CAMELYON16/README.md) on AWS Open Data, which publishes MD5 sums. The CAMELYON16 SHA-256 values were computed after the files matched those MD5 sums.

## Using fixtures in tests

TypeScript tests import the helpers:

```ts
import { fixturePath, syntheticPath } from "@parfocal/test-fixtures";

const slide = fixturePath("CMU-1-Small-Region.svs");
const tiny = syntheticPath("synthetic-jpeg.tiff");
```

`fixturePath` throws with the `pnpm fixtures` command to run when the file is not downloaded. Python tests read the same `fixtures.json` and cache directory.

## Synthetic slides

| File | Format |
|---|---|
| `synthetic-jpeg.tiff` | Generic tiled TIFF, JPEG tiles of 256 px tagged YCbCr (photometric 6), three levels from 1024 × 768, 0.5 µm per pixel |
| `synthetic-zlib.ome.tiff` | OME-TIFF with the same pyramid in SubIFDs and deflate tiles |
| `synthetic-big-endian.tiff` | Big-endian BigTIFF with the same pyramid in 32 px deflate tiles, so the tile offset arrays lie outside the first directory read |
| `synthetic-sparse.tiff` | `synthetic-jpeg.tiff` with level 0 tiles 1, 6 and 7 left out (offset and byte count 0), as Philips and Argos scanners do |
| `synthetic-jp2k-33005.tiff` | The same pyramid as JPEG 2000 tiles of Aperio compression 33005, with the multiple component transform on |
| `synthetic-jp2k-33003.tiff` | The same as 33005 under compression number 33003, so it checks routing and not the YCbCr layout |
| `synthetic-decoy.scn` | Leica SCN whose macro image (1536 × 2048) is larger than the slide (1024 × 768, three levels), so a reader that opens the largest image opens the wrong one. Made by `scripts/make_synthetic_scn.py` |
| `synthetic-jp2k-damaged.tiff` | `synthetic-jp2k-33005.tiff` with tile 1 stripped of its codestream marker and the body of tile 6 overwritten |
| `synthetic-channels-uint8.ome.tiff` | OME-TIFF with three 8-bit channels (DAPI, FITC, TRITC) as separate zlib pages, two SubIFD levels each |
| `synthetic-channels-uint16.ome.tiff` | The same with 16-bit samples |
| `synthetic-mxif-uint16-be.ome.tiff` | Big-endian BigTIFF OME with four 16-bit channels named like the Vanderbilt kidney MxIF scan (Hoechst, Laminin, Synaptopodin, THP), two SubIFD levels each in 32 px zlib tiles, so the tile offset arrays lie outside the first directory read. The first three channels equal `synthetic-channels-uint16.ome.tiff` |
| `synthetic-stains-12.ome.tiff` | OME-TIFF with 12 named 16-bit stains and no colours in the file, LZW with the horizontal predictor, two SubIFD levels each. Every stain has a background of 200 and one square of 9,000 at its own place. Made by `scripts/make_synthetic_stains.py` |
| `synthetic-grey.tiff` | Generic tiled TIFF with one 8-bit BlackIsZero sample, the luma of the same image, three levels in 256 px deflate tiles. Made by `scripts/make_synthetic_grey.py` |
| `synthetic-jpeg.ome.zarr/` | OME-Zarr 0.4 folder (Zarr version 2) of the same pyramid, one JPEG chunk of 256 px per tile with all three channels, quality 90 and 4:4:4 chroma, compressor `imagecodecs_jpeg` |
| `synthetic-jpeg-sharded.ome.zarr/` | OME-Zarr 0.5 folder (Zarr version 3) with the same JPEG chunks in shards of 2 × 2 chunks, with a crc32c shard index at the end. It stands in for the output of INGEST-015 (conversion fallback worker) |
| `synthetic-jpeg-converted.ome.zarr/` | `synthetic-jpeg.tiff` as the INGEST-015 converter writes it: OME-Zarr 0.5, unsharded, one JPEG chunk of 512 px per tile, quality 90 and 4:4:4 chroma |
| `synthetic-channels-uint16-converted.ome.zarr/` | `synthetic-channels-uint16.ome.tiff` as the INGEST-015 converter writes it: OME-Zarr 0.5, unsharded, 16-bit zstd chunks of 512 px with all three channels |

The Zarr folders are not in `fixtures.json`, which lists single files. `scripts/make_synthetic_zarr.py` writes the first two with the same command and packages as below. The converted ones come from `uv run python -m parfocal_ingest.conversion SOURCE STORE`, and `test_conversion.py` fails when they drift from a fresh conversion.

The image has a grid every 128 px, an L-shaped mark in the top left and a block in the bottom right, so flips and rotations show. Each level is the 2 × 2 mean of the level above. Regenerate them with

```
uv run --no-project --python 3.14 --with tifffile --with numpy --with imagecodecs packages/test-fixtures/scripts/make_synthetic.py
```

and the codec and channel files with the same command on `make_synthetic_codecs.py`, which needs the same packages. Either script also rewrites the `synthetic` checksums in `fixtures.json`. The OME-XML holds a random UUID, so every run changes the checksums. `make_synthetic_grey.py` and `make_synthetic_scn.py` each write one file with the same command and add only its checksum. Run `pnpm exec biome format --write packages/test-fixtures/fixtures.json` after any of them, because the scripts write the group lists one name per line.

## Reference tiles from the server reader

`reference-tiles/<slide>/` holds windows that the ingest worker's reader (OpenSlide, or tifffile for OME-TIFF) cut out of a slide, for INGEST-009 (the seams and correctness check). On an Aperio level whose OpenSlide downsample is not a whole number, such as 4.0004, the window is decoded from the stored JPEG or JPEG 2000 tiles instead, because OpenSlide resamples such a read by a fraction of a pixel ([ADR 0318](../../docs/adr/0318-aperio-coarse-levels-match-the-stored-tiles.md), coarse levels match the stored tiles). Each `manifest.json` lists one window per level for the two finest levels that hold at least 2 × 2 tiles, or for every such level on an Aperio slide with JPEG or JPEG 2000 tiles, centred on a tile corner and picked as the most textured of up to 25 corners. The browser reader test `packages/viewer-engine/test/pixel-source/reader-check.test.ts` reads the same windows through `openTiffSource` and must agree within the native JPEG agreement threshold, and on the Aperio slides within a largest difference of 1 (JPEG) or 3 (JPEG 2000) grey levels. `workers/ingest/tests/test_reference_tiles.py` checks that the committed tiles still match the server reader. Rewrite them with

```
PARFOCAL_UPDATE_GOLDEN=1 pnpm --filter @parfocal/ingest exec uv run --package parfocal-ingest pytest tests/test_reference_tiles.py
```

with the `small`, `formats` and `viewer` groups fetched, and look at the PNGs before committing. `python -m parfocal_ingest.reference_tiles SLIDE DIR` writes the same set for any other slide.
