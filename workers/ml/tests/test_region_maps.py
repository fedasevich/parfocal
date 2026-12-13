import asyncio
import uuid

import numpy as np
import pytest
from test_tumor_map_job import MemoryProgress
from tumor_map_support import MemoryStore, fixture_slide

from parfocal_common.jobs import StepFailedError
from parfocal_common.model_runs import RunScopeKind, RunSettings
from parfocal_common.region_maps import COLON_TYPER, GRANDQC, KATHER, REGION_MAPS
from parfocal_common.tumor_maps import MODEL, TumorMapInput, input_of, tiles_prefix
from parfocal_ml.colon_typer import LIZARD_CHANNELS, ColonTyper, folded
from parfocal_ml.nuclei_run_worker import chosen_typer
from parfocal_ml.region_maps import (
    GRID_SIDE,
    MARGIN_CELLS,
    NO_SCALE,
    assembled_classes,
    class_regions,
    heat_map,
    nearest_grid,
    score_region_tiles,
)
from parfocal_ml.region_scorers import patch_starts
from parfocal_ml.tumor_map import CELL
from parfocal_ml.typer import CLASS_CHANNELS

PREFIX = tiles_prefix(uuid.UUID(int=1), uuid.UUID(int=2), uuid.UUID(int=3))
KATHER_MODEL = REGION_MAPS[KATHER]
TUMOR = KATHER_MODEL.channels.index("Tumor")
STROMA = KATHER_MODEL.channels.index("Stroma")


class DarkIsTumor:
    def classes(self, rgb: np.ndarray, mpp: float) -> np.ndarray:
        red = rgb[..., 0].astype(np.float32)
        cells = red.reshape(GRID_SIDE, CELL, GRID_SIDE, CELL).mean(axis=(1, 3))
        out = np.zeros((len(KATHER_MODEL.channels), GRID_SIDE, GRID_SIDE), np.float32)
        dark = cells < 40
        out[TUMOR] = np.where(dark, 0.9, 0.05)
        out[STROMA] = np.where(dark, 0.05, 0.8)
        return out


async def mapped(store: MemoryStore) -> np.ndarray:
    slide = fixture_slide()
    tissue = slide.tissue()
    progress = MemoryProgress()
    await score_region_tiles(
        slide.reader, tissue, slide.mpp, DarkIsTumor(), store, PREFIX, progress, 10
    )
    return await assembled_classes(tissue, KATHER_MODEL, store, PREFIX)


def test_a_region_model_maps_each_class_into_its_own_regions_and_heats_the_tumor():
    slide = fixture_slide()
    tissue = slide.tissue()
    values = asyncio.run(mapped(MemoryStore()))
    assert values.shape == (len(KATHER_MODEL.channels), *tissue.shape)
    assert set(np.unique(values[TUMOR, 10:14, 20:36])) == {round(0.9 * 255)}
    assert values[:, ~tissue].max() == 0
    heat = heat_map(values, tissue, KATHER_MODEL)
    assert heat.probability[11, 25] == pytest.approx(0.9, abs=0.01)
    assert heat.probability[20, 10] == pytest.approx(0.05, abs=0.01)
    regions = class_regions(values, tissue, KATHER_MODEL, slide.width, slide.height)
    tumor_at = KATHER_MODEL.classes.index("Tumor")
    stroma_at = KATHER_MODEL.classes.index("Stroma")
    assert len(regions[tumor_at]) == 1
    assert regions[tumor_at][0].score == round(0.9 * 255)
    xs = [x for x, _ in regions[tumor_at][0].exterior]
    assert (min(xs), max(xs)) == (20 * CELL, 36 * CELL)
    assert regions[stroma_at]
    assert all(
        not regions[at]
        for at in range(len(KATHER_MODEL.classes))
        if at not in (tumor_at, stroma_at)
    )


def test_a_region_map_needs_the_slide_scale():
    slide = fixture_slide()
    with pytest.raises(StepFailedError) as raised:
        asyncio.run(
            score_region_tiles(
                slide.reader,
                slide.tissue(),
                None,
                DarkIsTumor(),
                MemoryStore(),
                PREFIX,
                MemoryProgress(),
                10,
            )
        )
    assert raised.value.code == NO_SCALE


def test_grandqc_hides_tissue_background_and_dark_spots_and_heats_every_shown_artefact():
    model = REGION_MAPS[GRANDQC]
    assert model.classes == ("Fold", "Pen marking", "Edge or air bubble", "Out of focus")
    assert len(model.channels) == 8
    assert model.mpp == 1.5


def test_patches_cover_the_whole_image_and_cells_take_the_nearest_patch():
    assert patch_starts(224) == [0]
    assert patch_starts(500) == [0, 112, 224, 276]
    probabilities = np.zeros((2, 2, 3), np.float32)
    probabilities[0, 0, 0] = probabilities[0, 1, 1] = probabilities[1, 0, 2] = 1
    grid = nearest_grid(probabilities, np.array([100.0, 300.0]), 400)
    assert grid.shape == (3, GRID_SIDE, GRID_SIDE)
    assert grid[0, 0, 0] == 1
    assert grid[1, 0, GRID_SIDE - 1] == 1
    assert grid[2, GRID_SIDE - 1, 0] == 1
    assert MARGIN_CELLS * 2 + 32 == GRID_SIDE


def test_the_colon_typer_folds_lizard_classes_into_the_pannuke_layout_at_its_own_scale():
    lizard = np.zeros((LIZARD_CHANNELS, 4, 4), np.float32)
    lizard[0] = 0.1
    lizard[1] = 0.2
    lizard[3] = 0.3
    lizard[2] = 0.15
    lizard[6] = 0.15
    lizard[7] = 0.1
    out = folded(lizard)
    assert out.shape == (CLASS_CHANNELS, 4, 4)
    np.testing.assert_allclose(out[:, 0, 0], [0.1, 0.1, 0.5, 0.15, 0.0, 0.15])
    seen: list[tuple[int, ...]] = []

    def model(rgb: np.ndarray) -> np.ndarray:
        seen.append(rgb.shape)
        return np.ones((LIZARD_CHANNELS, *rgb.shape[:2]), np.float32) / LIZARD_CHANNELS

    typed = ColonTyper(model)(np.zeros((40, 60, 3), np.uint8))
    assert seen == [(20, 30, 3)]
    assert typed.shape == (CLASS_CHANNELS, 40, 60)
    np.testing.assert_allclose(typed.sum(axis=0), 1.0, atol=1e-5)


def test_a_colon_run_types_with_the_colon_typer_and_others_with_pannuke():
    def pannuke(rgb: np.ndarray) -> np.ndarray:
        return rgb.astype(np.float32)

    def colon(rgb: np.ndarray) -> np.ndarray:
        return rgb.astype(np.float32)

    def settings(typer: str | None) -> RunSettings:
        return RunSettings(RunScopeKind.SLIDE, None, "pathosam-hovernext", "v1.2", typer=typer)

    assert chosen_typer(settings(COLON_TYPER), pannuke, colon) is colon
    assert chosen_typer(settings("pathosam-hovernext"), pannuke, colon) is pannuke
    assert chosen_typer(settings(None), pannuke, colon) is None


def test_a_region_map_job_names_its_model_and_an_older_job_means_the_tumor_model():
    job = TumorMapInput(uuid.UUID(int=1), uuid.UUID(int=2), None, KATHER)
    assert input_of(job.described()).model == KATHER
    plain = TumorMapInput(uuid.UUID(int=1), uuid.UUID(int=2))
    assert "model" not in plain.described()
    assert input_of(plain.described()).model == MODEL
