import asyncio
import logging
import os
import tempfile
import threading
import time
import uuid
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

import httpx2
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from parfocal_common.chunk_store import Cell
from parfocal_common.db import create_engine
from parfocal_common.gpu_usage import report_gpu_seconds
from parfocal_common.ingest import folder_of
from parfocal_common.jobs import StepFailedError, StepFunction, StepRun, Workflow, worker_name
from parfocal_common.model_artifacts import ModelArtifacts
from parfocal_common.model_runs import (
    INSTANSEG_DETECTOR,
    INSTANSEG_VERSION,
    MODEL_STAGE,
    NUCLEI_DETECTORS,
    STAGES,
    Detectors,
    ModelTier,
    RunScopeKind,
    RunSettings,
    model_runs,
    run_prefix,
    settings_of,
    workflow,
)
from parfocal_common.object_store import ObjectStore
from parfocal_common.outline_types import SINGLE_VIEW, TYPER_CLASSES, TYPER_TEMPERATURES
from parfocal_common.region_maps import COLON_TYPER
from parfocal_common.result_store import ObjectResultStore, ResultStore
from parfocal_common.settings import StorageSettings, load_settings
from parfocal_ml.colon_typer import fetched_colon_typer
from parfocal_ml.instanseg_detector import WEIGHTS_FILES as INSTANSEG_FILES
from parfocal_ml.instanseg_detector import CellSegmenter, InstanSegDetector, OnnxInstanSeg
from parfocal_ml.lab_model_worker import STORAGE_TIMEOUT_SECONDS, ScaledReader, passed
from parfocal_ml.nuclei import MapModel, Mask, OnnxPathoSam, PathoSamDetector, Quality
from parfocal_ml.outline_typer import typed_outlines
from parfocal_ml.outline_typer_worker import fetched_typer
from parfocal_ml.run_areas import AreaDetector, area_cells, inside_of, tumor_map_of
from parfocal_ml.run_result_set import result_set_stages
from parfocal_ml.sam_contract import GRAPHS
from parfocal_ml.stored_slides import StoredSlides
from parfocal_ml.tumor_map_job import SlideImage
from parfocal_ml.tumor_map_worker import (
    Drain,
    answer_of,
    drain_model_runs,
    drain_of,
    refuse_cpu_on_a_gpu,
)
from parfocal_ml.typer import Model as TyperModel
from parfocal_ml.typer import TypedNucleus
from parfocal_ml.whole_slide import (
    TISSUE_CELL,
    Detector,
    StepProgress,
    Tile,
    Window,
    plan_tiles,
    run_tiles,
    tile_sizes,
)

NOT_SERVED = "model-not-served"
NO_SCALE = "model-run-no-scale"
NO_AREA = "model-run-no-area"
TYPER_MISSING = "typer-weights-missing"
TYPER_NOT_ASKED = "typer-not-asked"
PROBABILITY_SCALE = 255
WEIGHTS_FAMILY = "pathosam-vit-b-ais"
WEIGHTS_VERSION = "v1.2"
WEIGHTS_FILES = (GRAPHS.encoder, GRAPHS.ais_decoder_full)
INSTANSEG_FAMILY = "instanseg-brightfield-nuclei"

GPU_REPORT_SECONDS = 20.0

type SlideOpener = Callable[[uuid.UUID, uuid.UUID, str | None], Awaitable[SlideImage]]
ORIGINAL_KEY = text("SELECT original_key FROM slides WHERE id = :slide_id")
logger = logging.getLogger("parfocal.nuclei_runs")


def probability_byte(value: float) -> int:
    return max(0, min(PROBABILITY_SCALE, round(value * PROBABILITY_SCALE)))


def typed_cell(cell: Cell, nucleus: TypedNucleus) -> Cell:
    return replace(
        cell,
        class_index=TYPER_CLASSES.index(nucleus.type),
        probs=[probability_byte(nucleus.probabilities[name]) for name in TYPER_CLASSES],
    )


def typed_cells(
    slide: SlideImage, cells: Sequence[Cell], typer: TyperModel, temperature: float
) -> list[Cell]:
    if not cells:
        return []
    nuclei = typed_outlines(slide, [tuple(cell.ring) for cell in cells], typer, temperature)
    return [typed_cell(cell, nucleus) for cell, nucleus in zip(cells, nuclei, strict=True)]


@dataclass
class TypingDetector:
    detector: Detector
    slide: SlideImage
    typer: TyperModel | None
    temperature: float = TYPER_TEMPERATURES[SINGLE_VIEW]
    classes: int = len(TYPER_CLASSES)

    async def detect(self, window: Window) -> Sequence[Cell]:
        cells = await self.detector.detect(window)
        if self.typer is None:
            return cells
        return await asyncio.to_thread(typed_cells, self.slide, cells, self.typer, self.temperature)


def quality_of(settings: RunSettings) -> Quality:
    return Quality.BEST if settings.tier in (None, ModelTier.BEST) else Quality.FAST


def points_of(coordinates: Any) -> list[tuple[float, float]]:
    if (
        isinstance(coordinates, Sequence)
        and len(coordinates) >= 2
        and all(isinstance(value, int | float) for value in coordinates[:2])
    ):
        return [(float(coordinates[0]), float(coordinates[1]))]
    if isinstance(coordinates, Sequence) and not isinstance(coordinates, str):
        return [point for item in coordinates for point in points_of(item)]
    return []


def bounds_of(settings: RunSettings, slide: Window) -> Window:
    scope = settings.scope or {}
    if settings.scope_kind is RunScopeKind.VIEW:
        return Window(int(scope["x"]), int(scope["y"]), int(scope["width"]), int(scope["height"]))
    if settings.scope_kind is RunScopeKind.SELECTION and tumor_map_of(scope) is not None:
        return slide
    if settings.scope_kind is RunScopeKind.SELECTION:
        geometry = scope.get("geometry")
        points = points_of(geometry.get("coordinates")) if isinstance(geometry, Mapping) else []
        if not points:
            raise StepFailedError(NO_AREA)
        xs, ys = [x for x, _ in points], [y for _, y in points]
        left, top = int(min(xs)), int(min(ys))
        return Window(left, top, int(max(xs)) - left + 1, int(max(ys)) - top + 1)
    return slide


async def run_of(step: StepRun, slide_id: uuid.UUID) -> tuple[RunSettings, str | None]:
    async with step.transaction() as connection:
        row = (
            await connection.execute(select(model_runs).where(model_runs.c.job_id == step.job_id))
        ).one()
        original = await connection.scalar(ORIGINAL_KEY, {"slide_id": slide_id})
    return settings_of(row), None if original is None else folder_of(str(original))


@dataclass
class MeteredProgress:
    inner: StepProgress
    gpu: str | None
    reported_until: float = field(default_factory=time.perf_counter)

    async def done(self) -> frozenset[int]:
        return await self.inner.done()

    async def total(self, count: int) -> None:
        await self.inner.total(count)

    async def mark(self, tile: Tile, objects: int, typed: int) -> None:
        await self.inner.mark(tile, objects, typed)
        if time.perf_counter() - self.reported_until >= GPU_REPORT_SECONDS:
            await self.report()

    async def should_stop(self) -> bool:
        return await self.inner.should_stop()

    async def report(self) -> None:
        now = time.perf_counter()
        await report_gpu_seconds(self.inner.step, now - self.reported_until, self.gpu)
        self.reported_until = now


def chosen_typer(
    settings: RunSettings, typer: TyperModel | None, colon_typer: TyperModel | None
) -> TyperModel | None:
    if settings.typer is None:
        return None
    return colon_typer if settings.typer == COLON_TYPER else typer


def cell_detector(
    settings: RunSettings,
    reader: ScaledReader,
    tissue: Mask,
    model: MapModel,
    instanseg: CellSegmenter | None,
) -> Detector:
    if settings.detector == INSTANSEG_DETECTOR:
        if instanseg is None:
            raise StepFailedError(NOT_SERVED)
        return InstanSegDetector(reader, instanseg)
    return PathoSamDetector(reader, model, quality_of(settings), tissue=tissue)


def nuclei_running(
    slide_of: SlideOpener,
    model: MapModel,
    store: ResultStore,
    gpu: str | None = None,
    typer: TyperModel | None = None,
    instanseg: CellSegmenter | None = None,
    colon_typer: TyperModel | None = None,
) -> StepFunction:
    async def run(step: StepRun) -> Mapping[str, Any]:
        slide_id = uuid.UUID(str(step.input["slide_id"]))
        settings, folder = await run_of(step, slide_id)
        if settings.detector not in NUCLEI_DETECTORS:
            raise StepFailedError(NOT_SERVED)
        image = await slide_of(step.tenant_id, slide_id, folder)
        if image.mpp is None:
            raise StepFailedError(NO_SCALE)
        quality = quality_of(settings)
        whole = Window(0, 0, image.width, image.height)
        tissue = image.tissue()
        core, halo = tile_sizes(image.mpp, quality.mpp)
        bounds = bounds_of(settings, whole)
        scope = settings.scope if settings.scope_kind is RunScopeKind.SELECTION else None
        area = await area_cells(
            scope,
            store,
            step.tenant_id,
            slide_id,
            tissue.shape,
            TISSUE_CELL,
        )
        plan = plan_tiles(whole, bounds, core, halo, tissue if area is None else tissue & area)
        if area is not None and not plan.tiles:
            raise StepFailedError(NO_AREA)
        typing = chosen_typer(settings, typer, colon_typer)
        reader = ScaledReader(image.reader, image.mpp)
        found = cell_detector(settings, reader, tissue, model, instanseg)
        inside = inside_of(scope, area, TISSUE_CELL)
        kept = None if inside is None else AreaDetector(found, inside)
        detector = TypingDetector(found if kept is None else kept, image, typing)
        prefix = run_prefix(step.tenant_id, slide_id, step.job_id)
        started = time.perf_counter()
        progress = MeteredProgress(StepProgress(step, typing=typing is not None), gpu, started)
        ran = await run_tiles(plan, plan.tiles, detector, store, prefix, progress)
        seconds = time.perf_counter() - started
        if ran:
            await progress.report()
        found = {"tiles": len(plan.tiles), "ran": ran, "seconds": round(seconds, 1)}
        if kept is not None:
            found = {**found, "kept_cells": kept.kept, "dropped_cells": kept.dropped}
        if settings.typer is None:
            return {**found, "untyped": TYPER_NOT_ASKED}
        return found if typing is not None else {**found, "untyped": TYPER_MISSING}

    return run


def nuclei_run_workflow(
    slide_of: SlideOpener,
    model: MapModel,
    store: ResultStore,
    gpu: str | None = None,
    typer: TyperModel | None = None,
    instanseg: CellSegmenter | None = None,
    colon_typer: TyperModel | None = None,
) -> Workflow:
    stages: dict[str, StepFunction] = dict.fromkeys(STAGES, passed)
    stages[MODEL_STAGE] = nuclei_running(slide_of, model, store, gpu, typer, instanseg, colon_typer)
    stages.update(result_set_stages(store))
    return workflow(stages)


async def drain_nuclei_runs(
    engine: AsyncEngine,
    plan: Workflow,
    worker: str,
    drain: Drain,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    on_left_waiting: Callable[[], None] | None = None,
) -> int:
    return await drain_model_runs(
        engine, plan, worker, drain, Detectors.PARFOCAL, sleep, on_left_waiting
    )


async def fetched_weights(storage: ObjectStore, folder: Path) -> Path:
    artifacts = ModelArtifacts(storage)
    for name in WEIGHTS_FILES:
        await artifacts.fetch(WEIGHTS_FAMILY, WEIGHTS_VERSION, name, folder / name)
    return folder


async def loaded_typer(storage: ObjectStore, folder: Path) -> TyperModel | None:
    try:
        return await fetched_typer(storage, folder)
    except Exception as error:
        logger.warning("The cells stay untyped, because the typer did not load: %s", error)
        return None


async def loaded_colon_typer(storage: ObjectStore, folder: Path) -> TyperModel | None:
    try:
        return await fetched_colon_typer(storage, folder)
    except Exception as error:
        logger.warning("Colon runs stay untyped, because the colon typer did not load: %s", error)
        return None


async def loaded_instanseg(storage: ObjectStore, folder: Path) -> OnnxInstanSeg | None:
    target = folder / INSTANSEG_FAMILY
    target.mkdir(parents=True, exist_ok=True)
    try:
        artifacts = ModelArtifacts(storage)
        for name in INSTANSEG_FILES:
            await artifacts.fetch(INSTANSEG_FAMILY, INSTANSEG_VERSION, name, target / name)
        return await asyncio.to_thread(OnnxInstanSeg, target)
    except Exception as error:
        logger.warning("InstanSeg runs fail as not served, because it did not load: %s", error)
        return None


async def drained_from_environment(
    call: Mapping[str, object], gpu: str | None, on_left_waiting: Callable[[], None] | None = None
) -> int:
    location = load_settings(StorageSettings).storage()
    engine = create_engine(os.environ["DATABASE_URL"])
    try:
        async with httpx2.AsyncClient(timeout=STORAGE_TIMEOUT_SECONDS) as http:
            storage = ObjectStore(location, http)
            with tempfile.TemporaryDirectory() as folder:
                weights = await fetched_weights(storage, Path(folder))
                model = await asyncio.to_thread(OnnxPathoSam, weights)
                refuse_cpu_on_a_gpu(tuple(model.encoder.get_providers()), gpu)
                typer = await loaded_typer(storage, Path(folder))
                colon_typer = await loaded_colon_typer(storage, Path(folder))
                instanseg = await loaded_instanseg(storage, Path(folder))
                if instanseg is not None:
                    refuse_cpu_on_a_gpu(instanseg.providers(), gpu)
                slides = StoredSlides(storage, Path(folder))
                try:
                    results = ObjectResultStore(storage)
                    plan = nuclei_run_workflow(
                        slides.open, model, results, gpu, typer, instanseg, colon_typer
                    )
                    return await drain_nuclei_runs(
                        engine,
                        plan,
                        worker_name(),
                        drain_of(call),
                        on_left_waiting=on_left_waiting,
                    )
                finally:
                    slides.close()
    finally:
        await engine.dispose()


def run_nuclei_runs(call: Mapping[str, object], gpu: str | None = None) -> dict[str, Any]:
    left = threading.Event()
    return answer_of(asyncio.run(drained_from_environment(call, gpu, left.set)), left)
