import io
import os
from pathlib import Path

import numpy as np
import pytest
from PIL import Image
from slide_support import opened
from test_pyramid import TABLES

from parfocal_ingest.channel_colours import stain_range
from parfocal_ingest.pyramid import Pyramid, Refusal, read_pyramid
from parfocal_ingest.thumbnail import OVERVIEW_SIDE, THUMBNAIL_SIDE, Previews, previews
from parfocal_ingest.thumbnail_backfill import thumbnail_from

GOLDEN = Path(__file__).resolve().parent / "golden" / "overviews"
GOLDEN_SIDE = 128
TOLERANCE = 3.0


def previews_of(name: str, workdir: Path) -> tuple[Pyramid, Previews]:
    slide = opened(name, workdir)
    assert isinstance(slide, tuple), slide
    path, found = slide
    pyramid = read_pyramid(path, found)
    assert isinstance(pyramid, Pyramid), pyramid
    assert found.format is not None
    return pyramid, previews(path, found.format, pyramid)


def decoded(data: bytes) -> Image.Image:
    image = Image.open(io.BytesIO(data))
    assert (image.format, image.mode) == ("JPEG", "RGB")
    return image


def small(image: Image.Image) -> Image.Image:
    scale = GOLDEN_SIDE / max(image.size)
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    return image.resize(size, Image.Resampling.BOX)


def difference(first: Image.Image, second: Image.Image) -> float:
    assert first.size == second.size
    a = np.asarray(first.convert("RGB"), dtype=np.float64)
    b = np.asarray(second.convert("RGB"), dtype=np.float64)
    return float(np.abs(a - b).mean())


def golden_for(name: str, image: Image.Image) -> Image.Image:
    path = GOLDEN / f"{name}.png"
    if os.environ.get("PARFOCAL_UPDATE_GOLDEN") == "1":
        GOLDEN.mkdir(parents=True, exist_ok=True)
        image.save(path, optimize=True)
    return Image.open(path)


@pytest.mark.parametrize("name", list(TABLES))
def test_every_fixture_matches_its_golden_overview(name: str, tmp_path: Path) -> None:
    pyramid, made = previews_of(name, tmp_path)
    overview, thumbnail = decoded(made.overview), decoded(made.thumbnail)
    base = pyramid.levels[0]
    for image, side in ((overview, OVERVIEW_SIDE), (thumbnail, THUMBNAIL_SIDE)):
        assert max(image.size) == min(side, max(base.width, base.height))
        assert abs(image.width / image.height - base.width / base.height) < 2 / min(image.size)
    reduced = small(overview)
    assert difference(reduced, golden_for(name, reduced)) <= TOLERANCE


def test_the_dicom_copy_matches_the_svs_it_came_from(tmp_path: Path) -> None:
    _, svs = previews_of("CMU-1-JP2K-33005.svs", tmp_path / "svs")
    _, dicom = previews_of("CMU-1-JP2K-33005-v2.zip", tmp_path / "dicom")
    first, second = decoded(svs.overview), decoded(dicom.overview)
    assert difference(small(first), small(second)) <= TOLERANCE


def test_a_ventana_bif_openslide_cannot_open_still_gets_a_thumbnail(tmp_path: Path) -> None:
    slide = opened("Ventana-1.bif", tmp_path)
    assert isinstance(slide, tuple), slide
    path, found = slide
    assert read_pyramid(path, found) == Refusal.UNREADABLE
    image = decoded(thumbnail_from(path, tmp_path))
    assert max(image.size) == THUMBNAIL_SIDE
    assert abs(image.width / image.height - 24576 / 21504) < 0.02
    assert np.asarray(image).std() > 5


def test_ycbcr_shown_as_rgb_fails_the_golden_check(tmp_path: Path) -> None:
    _, made = previews_of("JP2K-33003-1.svs", tmp_path)
    reduced = small(decoded(made.overview))
    misread = Image.frombytes("RGB", reduced.size, reduced.convert("YCbCr").tobytes())
    golden = Image.open(GOLDEN / "JP2K-33003-1.svs.png")
    assert difference(reduced, golden) <= TOLERANCE
    assert difference(misread, golden) > 10 * TOLERANCE


def test_a_slide_with_many_stains_shows_its_first_four_in_colour(tmp_path: Path) -> None:
    pyramid, made = previews_of("synthetic-stains-12.ome.tiff", tmp_path)
    overview = np.asarray(decoded(made.overview), dtype=np.int64)
    scale = overview.shape[1] / pyramid.levels[0].width
    shown = [
        tuple(int(v) for v in overview[round((160 + row * 220) * scale), round(x * scale)])
        for row, x in ((0, 160), (0, 380), (0, 600), (0, 820), (1, 160))
    ]
    wanted = [(0, 0, 255), (0, 255, 0), (255, 0, 0), (255, 255, 0), (0, 0, 0)]
    for found, colour in zip(shown, wanted, strict=True):
        assert max(abs(a - b) for a, b in zip(found, colour, strict=True)) < 12


def test_an_empty_stain_has_a_range_and_a_flat_one_is_not_stretched() -> None:
    assert stain_range(np.zeros((4, 4), np.uint16)) == (0.0, 1.0)
    low, high = stain_range(np.full((4, 4), 200, np.uint16))
    assert (low, high) == (200.0, 208.0)
