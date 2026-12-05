import json
from pathlib import Path

import pytest
import tifffile
from fixture_support import fixture_path

from parfocal_ingest.pyramid import main_series
from parfocal_ingest.restricted_ranges import (
    ByteRange,
    data_ranges,
    merged,
    ranges_document,
    restricted_ranges,
)

PRESENT: dict[str, list[tuple[int, int]]] = {
    "CMU-1-Small-Region.svs": [(387, 463), (1280, 431)],
    "CMU-1.svs": [(387, 463), (1280, 431)],
    "CMU-2.svs": [(387, 463), (1280, 431)],
    "JP2K-33003-1.svs": [(415, 422), (1280, 421)],
    "JP2K-33003-2.svs": [(415, 422), (1280, 421)],
    "CMU-1-JP2K-33005.svs": [(387, 463), (1280, 431)],
    "CMU-1.ndpi": [(1191, 408)],
    "OS-1.ndpi": [(1160, 396)],
    "Leica-1.scn": [(1616, 4668)],
    "OS-1.bif": [(1008, 3008)],
    "Huron-1-40x.tif": [(250, 230), (273, 530)],
    "Huron-1-Uncompressed.tif": [(250, 230), (273, 530)],
    "Argos-1.avs": [(1489, 508)],
    "Philips-3.tiff": [(387, 403), (791, 403)],
    "Philips-4.tiff": [(1816, 821)],
    "tumor_009.tif": [(3629, 1577)],
    "CMU-1-Saved-1_16.zip": [(615, 462), (563, 1128)],
    "CMU-1-JP2K-33005-v2.zip": [(387, 463), (1280, 431)],
    "Leica-4.zip": [(608, 547), (1491, 605)],
    "CMU-1.tiff": [],
    "test_001.tif": [],
    "synthetic-jpeg.tiff": [],
    "synthetic-zlib.ome.tiff": [],
}
ARCHIVES = {name for name in PRESENT if name.endswith(".zip")}
MOST_RANGES = 8


def covered(span: ByteRange, ranges: list[ByteRange]) -> bool:
    return any(start <= span[0] and span[1] <= end for start, end in ranges)


def overlaps(span: ByteRange, ranges: list[ByteRange]) -> bool:
    return any(span[0] < end and start < span[1] for start, end in ranges)


@pytest.mark.parametrize("name", sorted(set(PRESENT) - ARCHIVES))
def test_label_and_macro_pages_are_closed_and_the_pyramid_stays_open(name: str) -> None:
    path = fixture_path(name)
    ranges = restricted_ranges(path)
    assert len(ranges) <= MOST_RANGES
    with tifffile.TiffFile(path) as tiff:
        pyramid = main_series(tiff)
        assert pyramid is not None
        assert not any(overlaps(span, ranges) for span in data_ranges(pyramid))
        for width, height in PRESENT[name]:
            (image,) = [series for series in tiff.series if series.shape[:2] == (height, width)]
            assert all(covered(span, ranges) for span in data_ranges(image))
    if not PRESENT[name]:
        assert ranges == []


@pytest.mark.parametrize("name", sorted(ARCHIVES))
def test_an_archive_is_closed_whole(name: str) -> None:
    path = fixture_path(name)
    assert restricted_ranges(path) == [(0, path.stat().st_size)]


def test_a_file_that_is_not_a_tiff_is_closed_whole(tmp_path: Path) -> None:
    path = tmp_path / "original"
    path.write_bytes(b"DICM" * 100)
    assert restricted_ranges(path) == [(0, 400)]


def test_touching_ranges_merge_and_gaps_stay() -> None:
    assert merged([(30, 40), (0, 10), (10, 20), (35, 50)]) == [(0, 20), (30, 50)]


def test_the_document_lists_the_ranges() -> None:
    assert json.loads(ranges_document([(1, 2)])) == {
        "ranges": [[1, 2]],
        "identifying": [],
        "barcode": [],
    }
