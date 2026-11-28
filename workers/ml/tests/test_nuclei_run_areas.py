import asyncio
import json
import uuid
from collections.abc import Mapping
from typing import Any, cast

import numpy as np
import pytest
from nuclei_support import StainMaps, disks
from test_nuclei_run_typing import JOB, RADIUS, SLIDE, TENANT, TISSUE, FakeStep, slide_of
from tumor_map_support import MemoryStore

from parfocal_common.jobs import StepFailedError, StepRun
from parfocal_common.model_runs import RunScopeKind, RunSettings
from parfocal_common.result_imports import HEATMAP_FACTS, HEATMAP_GRID, result_set_prefix
from parfocal_ml import nuclei_run_worker
from parfocal_ml.nuclei_run_worker import NO_AREA, nuclei_running
from parfocal_ml.run_areas import NO_TUMOR_AREA, NO_TUMOR_MAP
from parfocal_ml.tumor_map import packed
from parfocal_ml.whole_slide import TISSUE_CELL

SIDE = 2048
MPP = 1.0
CORE = 384
COLUMNS = SIDE // CORE + 1
TUMOR_SET = uuid.UUID("00000000-0000-4000-8000-000000000004")
GRID = SIDE // TISSUE_CELL


def settings(scope: Mapping[str, Any]) -> RunSettings:
    return RunSettings(
        scope_kind=RunScopeKind.SELECTION,
        scope=scope,
        detector="pathosam-hovernext",
        detector_version="v1.2",
    )


def tissue_slide() -> Any:
    centres = [(float(x), float(y)) for y in range(40, SIDE, 120) for x in range(40, SIDE, 120)]
    rgb = disks(SIDE, SIDE, centres, RADIUS)
    rgb[(rgb == 240).all(axis=2)] = TISSUE
    return slide_of(rgb, MPP)


def store_with_map(flagged: np.ndarray) -> MemoryStore:
    store = MemoryStore()
    prefix = result_set_prefix(TENANT, SLIDE, TUMOR_SET)
    values = np.where(flagged, 230, 20).astype(np.uint8)
    facts = {"width": GRID, "height": GRID, "object_key": f"{prefix}{HEATMAP_GRID}"}
    store.objects[f"{prefix}{HEATMAP_FACTS}"] = json.dumps(facts).encode()
    store.objects[f"{prefix}{HEATMAP_GRID}"] = packed(values)
    return store


def ran(chosen: RunSettings, store: MemoryStore, monkeypatch: pytest.MonkeyPatch) -> FakeStep:
    async def run_of(step: object, slide_id: uuid.UUID) -> tuple[RunSettings, str | None]:
        return chosen, None

    async def no_gpu_seconds(step: object, seconds: float, gpu: str | None = None) -> None:
        return None

    async def open_slide(tenant: uuid.UUID, slide_id: uuid.UUID, folder: str | None) -> Any:
        return slide

    monkeypatch.setattr(nuclei_run_worker, "run_of", run_of)
    monkeypatch.setattr(nuclei_run_worker, "report_gpu_seconds", no_gpu_seconds)
    slide = tissue_slide()
    step = FakeStep(job_id=JOB)
    running = nuclei_running(open_slide, StainMaps(RADIUS), store, None, None)
    found = asyncio.run(running(cast("StepRun", step)))
    assert found is not None
    assert found["tiles"] == step.total == len(step.units)
    return step


def tumor_scope() -> dict[str, Any]:
    return {"tumor_areas": {"result_set_id": str(TUMOR_SET)}}


def test_a_tumor_areas_run_plans_only_the_tiles_under_the_flagged_areas(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    flagged = np.zeros((GRID, GRID), bool)
    flagged[0:3, 0:3] = True
    flagged[26:29, 26:29] = True
    step = ran(settings(tumor_scope()), store_with_map(flagged), monkeypatch)
    assert set(step.units) == {0, 4 * COLUMNS + 4}


def test_a_drawn_area_run_plans_only_the_tiles_its_outline_touches_not_its_bounding_box(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    outline = [[0, 0], [700, 0], [700, 300], [300, 300], [300, 1500], [0, 1500], [0, 0]]
    scope = {"geometry": {"type": "Polygon", "coordinates": [outline]}}
    step = ran(settings(scope), MemoryStore(), monkeypatch)
    box_columns = 2
    assert set(step.units) == {0, 1, box_columns, 2 * box_columns, 3 * box_columns}


def test_a_tile_half_inside_the_tumor_areas_keeps_only_the_cells_inside(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    whole = np.zeros((GRID, GRID), bool)
    whole[0:6, 0:6] = True
    half = np.zeros((GRID, GRID), bool)
    half[0:6, 0:3] = True
    full = ran(settings(tumor_scope()), store_with_map(whole), monkeypatch)
    step = ran(settings(tumor_scope()), store_with_map(half), monkeypatch)
    assert set(step.units) == set(full.units) == {0}
    assert full.units[0]["objects"] == 9
    assert step.units[0]["objects"] == 6


def test_a_drawn_area_keeps_only_the_cells_inside_its_outline(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    outline = [[0, 0], [200, 0], [200, 380], [0, 380], [0, 0]]
    scope = {"geometry": {"type": "Polygon", "coordinates": [outline]}}
    step = ran(settings(scope), MemoryStore(), monkeypatch)
    assert set(step.units) == {0}
    assert step.units[0]["objects"] == 6


def failure_of(chosen: RunSettings, store: MemoryStore, monkeypatch: pytest.MonkeyPatch) -> str:
    with pytest.raises(StepFailedError) as failure:
        ran(chosen, store, monkeypatch)
    return failure.value.code


def test_a_tumor_areas_run_fails_with_a_reason_when_the_map_is_missing_or_flags_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    chosen = settings(tumor_scope())
    assert failure_of(chosen, MemoryStore(), monkeypatch) == NO_TUMOR_MAP
    empty = store_with_map(np.zeros((GRID, GRID), bool))
    assert failure_of(chosen, empty, monkeypatch) == NO_TUMOR_AREA


def test_a_drawn_area_outside_the_tissue_fails_instead_of_sealing_an_empty_set(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    outline = [[5000, 5000], [5400, 5000], [5400, 5400], [5000, 5000]]
    scope = {"geometry": {"type": "Polygon", "coordinates": [outline]}}
    assert failure_of(settings(scope), MemoryStore(), monkeypatch) == NO_AREA
