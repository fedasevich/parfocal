import io
from collections.abc import Callable
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from parfocal_common.region_maps import GRANDQC, KATHER, REGION_MAPS
from parfocal_ml.colon_typer import ColonTyper, colon_typer_at
from parfocal_ml.region_maps import GRID_SIDE, READ_SIDE
from parfocal_ml.region_scorers import OnnxGrandQc, OnnxKather
from parfocal_ml.sam_contract import onnx_dir
from parfocal_ml.typer import PANNUKE_TYPES

pytestmark = pytest.mark.weights

FIXTURES = Path(__file__).parent / "fixtures" / "region-models.npz"
FOLD = 2


def fixture_bytes(name: str) -> io.BytesIO:
    return io.BytesIO(np.load(FIXTURES)[name].tobytes())


def fixture_image(name: str) -> np.ndarray:
    return np.asarray(Image.open(fixture_bytes(name)).convert("RGB"))


def fixture_mask(name: str) -> np.ndarray:
    mask = np.asarray(Image.open(fixture_bytes(name)))
    return mask if mask.ndim == 2 else mask[..., 0]


def onnx_of(name: str, export: Callable[..., Path]) -> Path:
    path = onnx_dir() / name
    if path.is_file():
        return path
    pytest.importorskip("torch")
    try:
        return export(target=path)
    except OSError as error:
        pytest.skip(f"the official weights for {name} could not be fetched: {error}")


@pytest.fixture(scope="module")
def grandqc() -> OnnxGrandQc:
    from parfocal_ml.region_export import grandqc_onnx

    return OnnxGrandQc(onnx_of("grandqc-artefacts.onnx", grandqc_onnx))


@pytest.fixture(scope="module")
def kather() -> OnnxKather:
    from parfocal_ml.region_export import kather_onnx

    return OnnxKather(onnx_of("kather-resnet18.onnx", kather_onnx))


@pytest.fixture(scope="module")
def colon() -> ColonTyper:
    from parfocal_ml.region_export import colon_typer_onnx

    return colon_typer_at(onnx_of("hovernext-lizard.typer.onnx", colon_typer_onnx))


def test_grandqc_finds_the_fold_on_a_held_out_colon_tile(grandqc: OnnxGrandQc):
    rgb = fixture_image("grandqc_tile")
    truth = fixture_mask("grandqc_mask")
    probabilities = grandqc.run(rgb)
    assert probabilities.shape == (len(REGION_MAPS[GRANDQC].channels), *rgb.shape[:2])
    np.testing.assert_allclose(probabilities.sum(axis=0), 1.0, atol=1e-4)
    called = probabilities.argmax(axis=0) == FOLD
    folded = truth == FOLD
    dice = 2 * (called & folded).sum() / (called.sum() + folded.sum())
    assert dice > 0.7


def test_grandqc_scores_a_slide_tile_on_the_cell_grid(grandqc: OnnxGrandQc):
    rgb = np.asarray(Image.fromarray(fixture_image("grandqc_tile")).resize((READ_SIDE, READ_SIDE)))
    grid = grandqc.classes(rgb, 1.5 * 512 / READ_SIDE)
    assert grid.shape == (len(REGION_MAPS[GRANDQC].channels), GRID_SIDE, GRID_SIDE)
    assert grid[FOLD].max() > 0.5


def test_the_kather_head_types_held_out_colorectal_patches(kather: OnnxKather):
    channels = REGION_MAPS[KATHER].channels
    patches = np.stack([fixture_image("kather_tum"), fixture_image("kather_adi")])
    called = [channels[index] for index in kather.run(patches).argmax(axis=1)]
    assert called == ["Tumor", "Adipose"]


def test_the_kather_head_maps_a_slide_tile_on_the_cell_grid(kather: OnnxKather):
    tumor = fixture_image("kather_tum")
    rgb = np.asarray(Image.fromarray(np.tile(tumor, (6, 6, 1))).resize((READ_SIDE, READ_SIDE)))
    grid = kather.classes(rgb, 1344 * 0.5 / READ_SIDE)
    assert grid.shape == (len(REGION_MAPS[KATHER].channels), GRID_SIDE, GRID_SIDE)
    assert (grid.argmax(axis=0) == REGION_MAPS[KATHER].channels.index("Tumor")).mean() > 0.8


def test_the_colon_typer_calls_tumor_patch_nuclei_epithelial(colon: ColonTyper):
    tumor = fixture_image("kather_tum")
    rgb = np.asarray(Image.fromarray(tumor).resize((448, 448)))
    class_map = colon(rgb)
    assert class_map.shape == (1 + len(PANNUKE_TYPES), 448, 448)
    nuclei = class_map[0] < 0.5
    assert nuclei.mean() > 0.05
    mass = class_map[1:, nuclei].mean(axis=1)
    called = PANNUKE_TYPES[int(mass.argmax())]
    assert called in ("epithelial", "neoplastic")
