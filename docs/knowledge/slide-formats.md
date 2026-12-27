# Slide formats at ingest

How an upload is identified before any reader opens it. The readers per format are in [ADR 0043](../adr/0043-server-slide-reading.md).

## Identification is by content, with extensions only for multi-file formats

`parfocal_ingest.identify.identify(handle, file_name)` reads the first 4 KB. Magic bytes pick TIFF or BigTIFF, ZIP, CZI (`ZISRAWFILE`), ZVI (an OLE compound file), DICOM (`DICM` at byte 128), iSyntax (`DPUfsImport` in a file that is not a TIFF) and plain pictures. Inside a TIFF, `tifffile`'s series flags (`svs`, `ndpi`, `scn`, `bif`, `philips`, `avs`, `ome`) and the `Software` tag (`NDP`, `ScanOutputManager`, `Philips`, `MACROscan` for Huron) name the vendor, and anything else is a generic TIFF. The extension matters only for formats that cannot be judged from one file: `.mrxs`, `.vms`, `.vmu`, `.vsi` and `.ets` are refused with "upload the whole folder as one .zip". A lone `.mrxs` is in fact a JPEG thumbnail, so content alone would call it a picture.

## A zip is either a MIRAX folder or a DICOM set

A zip with a `.mrxs` and a `Slidedat.ini` is MIRAX. A zip whose files are all `.dcm` (or a `DICOMDIR`) is a DICOM set. Two OpenSlide test files with DICOM-looking names are zips of DICOM instances: `CMU-1-JP2K-33005-v2.zip` and `Leica-4.zip`.

## An uploaded MIRAX or DICOM zip is converted in the validate step

INGEST-033 (uploaded MIRAX and DICOM zips open in the viewer) runs `parfocal_ingest.pyramid_tiff:convert_upload` in the isolated parser in place of `validate_upload` when `converted_at_ingest` holds. The parent moves `original.tiff` out of the output folder, sends it to the slide's `original.tiff` key and keeps it under `objects/` so later steps skip the download. The validate result carries `served_key`, `served_bytes` and `served_sha256`. Index and derive then read the TIFF as `generic-tiff`, derive still takes the label and macro from the zip through `source`, and publish keeps the format, sets the variant `pyramid-tiff` and never copies the zip. A conversion that fails for any reason other than a refusal is refused as `unconvertible`. The converter streams 256 px tiles from 1024-row bands into tifffile, so no level is held whole, and the conversion call alone may return up to `CONVERTED_LIMIT_BYTES` (16 GiB) because a converted DICOM is about 8.5 times its zip. The upload window takes a `.zip` as a slide, and it still zips a MIRAX folder itself but not a folder of `.dcm` files.

## The formats CI job proves the corpus

The `formats` job in `.github/workflows/ci.yml` fetches the `small` and `formats` fixture groups (about 2.3 GB, kept in the Actions cache) and runs `workers/ingest/tests` with `PARFOCAL_REQUIRE_FIXTURES=small,formats`, so a missing fixture fails instead of skipping. The `big`, `huge` and `camelyon` groups are too large for the cache. Their rows skip in CI and run on a machine that has them.

## The level table comes from the stored file, the scale from the reader

`parfocal_ingest.pyramid.read_pyramid(path, identified)` returns a `Pyramid` or a `Refusal`. Each level has the downsample, the content size, and the stored size, tile size, compression and photometric interpretation. TIFF-family files are read with `tifffile` series, because the browser reads the stored file and must see the same levels. MIRAX goes through OpenSlide and DICOM through wsidicom. Microns per pixel and the objective power come from the reader of record in ADR 0043 (OpenSlide, the OME XML for OME-TIFF, wsidicom for DICOM). A zip is unpacked first with `unpack`, which refuses entries that leave the folder.

- The pyramid is the largest series that is not a thumbnail, label, macro, map, overview or probability image. In `Leica-1.scn` this skips the 1616×4668 macro and takes the 36832×38432 slide. An SCN file with more than one main image (an image whose view is not the whole collection) is refused as multi-region, as OpenSlide does with `Leica-3.scn`. The browser reader follows the same rule without a slide index: it reads the SCN XML in the first ImageDescription, takes the IFDs of the one image whose view is not the whole collection (channel 0, plane 0, ordered by `r`) and throws `MultiRegionScnError` for more than one, because the largest-area rule alone would open a macro that is bigger than the slide. `synthetic-decoy.scn` (made by `make_synthetic_scn.py`) has a 1536×2048 macro and a 1024×768 main image. Source: VIEW-015.
- The downsample of each level is the smallest power of two above the previous level's that fits both sides: the stored size lies between `floor(base / f) - 1` and `ceil(base / f)` rounded up to the tile size. This covers floor, ceil, Leica's round-half-even and tile padding (POC doc 06, section 14). The content size is `min(stored, ceil(base / f))`. A level that fits no factor is dropped with a `level-skipped` notice. Taking `base / stored` instead is wrong by up to 63% on padded files.
- `tifffile` already reports the content size for Philips TIFF, so the padding rule shows up only on files whose levels are padded in the IFDs. The unit test uses the raw `tumor_009.tif` IFD sizes from the POC.
- BIF levels are stored as unstitched tile grids (118784×102000 for `OS-1.bif`). The content size comes from OpenSlide's stitched level sizes (105813×93951). `Ventana-1.bif` fails in OpenSlide and is refused as unreadable. The browser opens `ventana-bif` with the TIFF reader from the default registry. `signedOpenRequest` fetches `tile-index.json` beside `levels.json` for a BIF and passes its `tileKind` and `stitching`, inflating the sidecar itself because the edge sends the stored gzip bytes with no `Content-Encoding`. Ingest refuses a BIF whose frame overlap is unknown and writes an exact grid as stitching with an advance equal to the frame size, and the app asks for re-ingest when a BIF sidecar has no stitching ([ADR 0307](../adr/0307-a-bif-is-refused-only-when-its-frame-overlap-is-unknown.md), a BIF is refused only when its frame overlap is unknown).
- The photometric value is the colour space of the decoded samples. Aperio JPEG 2000 33003 is tagged RGB but decodes to YCbCr, so it is reported as `ycbcr`. DICOM `YBR_ICT` and `YBR_RCT` are reported as `rgb`, because the JPEG 2000 decoder undoes that transform.
- A pixel size above 100 µm or missing is unusable (CMU-1.tiff reports 1000). When it is missing and the objective power is known, it is estimated as `10 / power` with an `mpp-estimated` notice. When the power is missing it is estimated as the nearest of 1.25x, 2.5x, 5x, 10x, 20x and 40x to `10 / mpp` with an `objective-estimated` notice. Philips and Huron files never state the power. With neither value the slide gets `mpp-missing` and `objective-missing`.
- Argos stacked files have 5 focal planes, stored from `MinZ` to `MaxZ` of the metadata in TIFF tag 65000. OpenSlide shows the plane at Z 0, the third of five in `Argos-1-Stacked.avs` and not the first in the file, so they get a `first-plane-only` notice. The browser reader and the sidecar tile index name the same plane. Source: VIEW-016, [result](../results/2026-11-14-philips-huron-argos-reader-agreement.md).

## Thumbnails and overviews are rendered from the pyramid

`parfocal_ingest.thumbnail.previews` renders a 1024 px overview and a 256 px thumbnail as JPEG ([ADR 0075](../adr/0075-slide-thumbnails-and-overviews.md)). OpenSlide's own `get_thumbnail` is not used, because for Leica SCN it draws the whole glass canvas (53130×153470 for `Leica-1.scn`) with the slide as a small patch. The render crops to `openslide.region[0]` instead. OpenSlide returns RGBA with transparent absent tiles, so the image is flattened onto the slide's background colour. wsidicom's `read_region` takes the level as the power of two (0, 2, 4), not the index.

Goldens live in `workers/ingest/tests/golden/overviews` at 128 px. After a deliberate change, rewrite them with `PARFOCAL_UPDATE_GOLDEN=1 uv run pytest workers/ingest/tests/test_thumbnail.py` and look at every changed image before committing.

## Labels and macros are no longer stored

Labels and macros can carry names and barcodes, so since [ADR 0450](../adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders and everything clinical is removed) the app neither extracts nor serves them. Never log such images or commit them as goldens. The original file still holds them, which the next section covers. Which files carry what: SVS, Huron, MIRAX, Philips-3 and the DICOM sets have both, NDPI, Leica SCN, BIF, Argos, Philips-4 and the CAMELYON tumour slide have only a macro, and generic TIFF and the CAMELYON test slide have neither. The Leica SCN macro is the 1616×4668 image that the level table skips, and the BIF macro is the `Overview` series of the whole glass. `test_restricted_ranges.py` holds their sizes.

## The macro often shows the label area, the overview never does

A file with only a macro is not safer than one with a label. Looked at on 2026-10-31 for SEC-009 (slide label and macro image handling): the macros of `CMU-1.ndpi` (a handwritten "CMU-1"), `Leica-1.scn` (a barcode, a data matrix and an accession-style number), `OS-1.bif` (a barcode and numbers) and `Argos-1.avs` (a case number and a data matrix) all show the label area readably. `CMU-1-Small-Region.svs` shows the label area dark, and `Philips-3.tiff`, `tumor_009.tif` and `Huron-1-40x.tif` crop most of it away. The rendered thumbnail and overview come from the slide's level 0 area and never show the label area, which the committed overview goldens confirm for every fixture. So the label and the macro get the same rules, and the previews need none. The original file still holds the label and macro pages on SVS, NDPI, SCN, BIF, Argos, Huron and Philips TIFF, and in their own files inside a MIRAX folder or a DICOM set, so serving byte ranges of the original can leak them, which decision 10e (how the original keeps its label pages out of reach) in [decisions.md](../decisions.md) asks the owner about.

## The tissue mask is a grid of 64 px cells

`parfocal_ingest.tissue.tissue_mask` returns one boolean per 64×64 level-0 pixel cell, as the POC did. Saturation separates stain from glass better than brightness, because pen marks and the label edge are dark but grey. The Otsu threshold has a floor of 20, so empty glass gives an empty mask instead of thresholding noise. The mask is grown by one cell, because a cell at the tissue edge is half glass and the plain threshold missed about 2.5% of the annotated tumour on CAMELYON16 ([result](../results/2026-10-18-tissue-mask-camelyon.md)).

## Uploads are checked by structure, not by an antivirus

There is no malware scanner ([ADR 0081](../adr/0081-uploads-are-checked-by-structure.md)). Anything that is not a supported slide or archive is refused at identification, including the EICAR test file whatever its name. `parfocal_ingest.integrity.check_integrity` then refuses a TIFF-family file when any tile or strip of any page ends past the end of the file (a cut-off upload still has a valid header, so identification alone passes it), and a zip when any member fails its CRC. Sparse tiles with a byte count of 0 are allowed, because Philips files leave tiles out on purpose.

## The browser reads through PixelSource, with workarounds for geotiff.js and zarrita

`packages/viewer-engine/src/pixel-source` reads TIFF with geotiff.js 3.0.5 and OME-Zarr with zarrita 0.7.5 ([ADR 0099](../adr/0099-tiff-and-zarr-readers-in-the-browser.md)). The ADR lists every workaround with its fixture. The ones a later session is most likely to trip over:

- geotiff's JPEG decoder returns raw Y, Cb and Cr. `readRasters` leaves them so, and `readRGB` converts them. Apply the transform exactly once: a decoder that already returns RGB, such as a native browser decode, must not be followed by `readRGB`.
- In a big-endian file every tag array that geotiff defers (tile offsets and byte counts on any real slide) is read as little-endian, because `DeferredArray` hard-codes the byte order. A BigTIFF then fails with "exceeds MAX_SAFE_INTEGER". Setting `tiff.parser.eager = true` before reading any image avoids it.
- geotiff never follows SubIFDs. An OME-TIFF pyramid stored there shows as one level unless the SubIFD offsets are parsed with `tiff.parser.parseFileDirectoryAt`.
- Deferred tags throw from `getValue` and are not properties of `fileDirectory`. Load them with `loadValue` while opening, never from the tile path.
- zarrita fills a missing chunk with `fill_value`. Only a store that reports the miss can tell an unwritten chunk from black. zarrita 0.7.5 no longer breaks behind an SPA fallback that answers metadata probes with HTML, which the POC hit.
- An inner chunk that a shard leaves out never reaches the store, because zarrita reads the shard index itself and returns fill. Only the absence map in the slide index, which `parfocal_ingest.zarr_index` now writes for sharded stores too, makes that tile absent. zarrita 0.7.5 also reads the shard index from the end of the file only.
- JPEG chunks are the zarrita codec `imagecodecs_jpeg` in `pixel-source/zarr/jpeg-chunk.ts`: one chunk of shape `[3, height, width]` per tile. zarrita's codec registry is global, so the store wrapper writes a token into the codec configuration to tie each array to its own source and its `nativeJpeg` choice. `*.zarr/` is ignored by git outside `packages/test-fixtures/synthetic/`. Source: VIEW-017, [ADR 0305](../adr/0305-jpeg-chunks-in-ome-zarr-and-absent-inner-chunks.md).
- The browser source reads pixel size from Aperio `MPP`, OME-XML, Philips XML and the resolution tags. For Philips XML (`Philips-4.tiff`, `Philips-3.tiff`, `tumor_009.tif`) it takes `DICOM_PIXEL_SPACING` of the scanned image whose `PIM_DP_IMAGE_TYPE` is `WSI`, in millimetres, rows first, so the first number is y and the second is x. A slide index from ingest still wins when one is given. Source: VIEW-016.

Tests serve fixtures from a local HTTP server with range requests, so they exercise the same `fromUrl` and `FetchStore` paths as the browser. Source: STACK-016 and VIEW-003.

## The browser's JPEG decoder is checked per file, and Aperio SVS fails the check

`createImageBitmap` decodes TIFF JPEG tiles 7 to 15 times faster than geotiff, in the page and in a dedicated worker, but a tile is not always a complete JPEG. When the tables sit in `JPEGTables`, the splice (tables without their EOI, then the tile without its SOI) decodes without an error to a wrong picture on all three Aperio SVS fixtures (mean absolute error 49 to 60 of 255). The source decodes one tile both ways before its first read, and the decode workers do it at open. It keeps the native decoder only at an error of 3 or less. Philips, Argos, Leica SCN, generic TIFF and CAMELYON files pass at 1.1 to 2.3, and Huron-1-40x.tif fails at 5.44. The error depends on the tile, so the probe takes the tile with the most bytes. Tags do not tell the cases apart. Source: VIEW-005, [result](../results/2026-10-25-native-jpeg-validation.md), [ADR 0110](../adr/0110-native-jpeg-decode-and-tissue-fit.md).

## Aperio JPEG 2000 comes out of OpenJPEG as RGB, so the browser must not convert it again

Aperio compression 33003 is stored as YCbCr and ingest's decoder returns it as YCbCr, which is why the pyramid reports it as `ycbcr`. The OpenJPEG build in the browser (`@cornerstonejs/codec-openjpeg`) converts to RGB itself, and 33005 gets the codestream's own transform. The browser source therefore reads both with plain `readRasters` and no `readRGB`. Against OpenSlide the mean absolute error was 0.40 to 0.48 per tile at level 0 of `JP2K-33003-1.svs`, and a second conversion would be far outside that. `workarounds.test.ts` and `jpeg2000.test.ts` pin the OpenSlide means of a stained tile and skip when the slide is not cached. The synthetic `33003` fixture is tifffile output with the multiple component transform on, so it only checks the routing by compression number. The codec lives in the decode workers and throws `MainThreadCodecError` on a page, a damaged tile becomes a flat grey of 160, and an absent tile (byte count 0) stays white glass. Source: VIEW-011, [ADR 0111](../adr/0111-jpeg-2000-in-the-decode-workers-and-ome-channel-pages.md), [result](../results/2026-10-26-jpeg-2000-in-the-decode-workers.md).

## An OME-TIFF stores each channel as its own page

tifffile writes a `CYX` stack as one tiled page per channel with `SamplesPerPixel` 1, and the pyramid of each channel in that page's SubIFDs. `largestPyramid` sees one run per channel and takes the first, so the source showed a single grey channel until `ome-channels.ts` read the channel list from the OME XML. The channel `c` of a level is the page `base + c` at the same sub level. The colour is a signed 32-bit RGBA integer in the XML, so `-16776961` is red. A file whose `Pixels` element has a Z or T stack and a dimension order that does not start with `XYC`, or whose channels have more than one sample, is not read as channels. Source: VIEW-012, [result](../results/2026-10-26-ome-channel-contrast-through-viv.md).

The Viv route sends every slide whose source is not labelled `rgb` to its channel levels. A one-sample BlackIsZero TIFF and a one-channel OME-Zarr are labelled `grey` and draw as one white channel over the full sample range, so they look grey. Before VIEW-062 only `channels` went that way and a grey slide failed to open. A 16-bit RGB TIFF is still labelled `rgb`, and the RGB levels still refuse it with an error the screen shows. The fixture is `synthetic-grey.tiff` and the golden is `viv-synthetic-grey-tiff-fit`. Source: VIEW-062, [viewer engine review](../results/2026-11-09-viewer-engine-review.md), finding 3.

## Fluorescence slides with many stains

A real 39-channel PhenoCycler file and a 22-channel Orion file showed four faults that the synthetic slides with 3 and 4 channels hid (PILOT-156, contrast and fluorescence channels, 2026-12-27).

- Viv mixes at most 10 channels. A slide with more loads only the shown ones into fixed slots (`channelSlots` in `viv-channel-levels.ts`), starts with the first 4 and refuses an 11th.
- The TIFF source read every channel for each channel asked. `getRaster` now takes `channels` and reads only those pages. The OME-Zarr source ignores it and still reads all.
- geotiff 3.0.5 crashes on valid LZW data when its table fills up, because its arrays end at 4,093 entries. `tiff/lzw.ts` replaces that decoder. It gave the same bytes as imagecodecs on 252 blocks, 219 of the real file and 33 made up ones.
- The range of a stain is measured over samples above 0, from the 10th percentile to 99.8, because most of a scan is empty. The server preview (`channel_colours.py`) uses the same rule, and needs `imagecodecs` to read LZW with tifffile.

The Orion slide sends about 80 MB for its first view of 4 stains, because its 16-bit tiles are 1,024 px wide and barely compress.

An uploaded OME-TIFF whose first level is grey gets the stain name "Fluorescence" instead of the default "H&E" (`is_fluorescent` in `pyramid.py`). A person can still change it.

## Counting stained cells on immunohistochemistry slides

- The darkness of a cell is the mean optical density inside its outline, unmixed with fixed white and fixed stain colors ([ADR 0462](../adr/0462-stain-darkness-is-a-side-file-of-mean-optical-density.md), stain darkness as a side file). It lives in its own file beside the cells, so the cell tiles stay as they were.
- Black marking ink, pigment and red blood cells also absorb blue light and count as brown. An inked public slide had 87% of its brown outside every nucleus, a good one 27%, so the panel warns from 40%.
- One cutoff does not fit every slide. A person looks at each slide and sets it there.
- Look at a slide before using it as an example. Of three public Ki-67 slides only one was clear enough.
- Data the seed reads must be listed in `SEED_DATA` of `modal_app.py`. The seed skips a missing example without a message.
