import time
import uuid
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from typing import Any, Protocol

import numpy as np
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_common.gpu_usage import report_gpu_seconds
from parfocal_common.jobs import JobStoppedError, StepFailedError, StepRun, Workflow
from parfocal_common.model_runs import PIN_CLASS, SEAL_RESULT
from parfocal_common.region_maps import region_map_of
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import ResultStore
from parfocal_common.tumor_maps import (
    MAX_TILES,
    MODEL,
    SCORED,
    STORED,
    TUMOR_CLASS,
    claimed_input,
    tile_key,
    tiles_prefix,
    workflow,
)
from parfocal_ml.gpu_pool import Family
from parfocal_ml.region_maps import (
    ClassScorer,
    assembled_classes,
    class_regions,
    heat_map,
    score_region_tiles,
    store_class_regions,
)
from parfocal_ml.tumor_map import (
    CELL,
    Mask,
    RegionReader,
    Rgb,
    Scorer,
    TumorMap,
    decoded,
    packed,
    planned_tiles,
    score_tile,
    store_tumor_map,
    stored_values,
    tile_cells,
    tissue_cells,
    unpacked,
)
from parfocal_ml.tumor_regions import TUMOR_CLASS_INDEX, TumorRegion, tumor_regions

POOL_FAMILY = Family.DETECTOR_GOOD
TOO_LARGE = "tumor-map-too-large"
NOT_SERVED = "model-not-served"
ADD_TUMOR_REGION = text(
    "INSERT INTO result_objects "
    "(tenant_id, result_set_id, kind, number, geometry, class_index, score) "
    "SELECT :tenant_id, :result_set_id, 'region', :number, shape, :class_index, :score "
    "FROM (SELECT ST_GeomFromEWKT(:shape) AS shape) AS drawn WHERE ST_IsValid(shape) "
    "ON CONFLICT DO NOTHING"
)
TUMOR_REGIONS = text(
    "SELECT count(*) FROM result_objects WHERE result_set_id = :result_set_id "
    "AND kind = 'region' AND class_index = :class_index"
)


@dataclass(frozen=True)
class SlideImage:
    reader: RegionReader
    thumbnail: Rgb
    downsample: float
    width: int
    height: int
    mpp: float | None
    level_count: int | None = None
    mpp_source: str | None = None

    def tissue(self) -> Mask:
        return tissue_cells(self.thumbnail, self.downsample, self.width, self.height)


type SlideOpener = Callable[[uuid.UUID, uuid.UUID, str | None], Awaitable[SlideImage]]


class Progress(Protocol):
    async def done(self) -> frozenset[int]: ...

    async def total(self, count: int) -> None: ...

    async def mark(self, index: int) -> None: ...

    async def should_stop(self) -> bool: ...


GPU_REPORT_SECONDS = 20.0


@dataclass
class StepProgress:
    step: StepRun
    gpu: str | None = None
    clock: Callable[[], float] = time.perf_counter
    reported_until: float = field(init=False)

    def __post_init__(self) -> None:
        self.reported_until = self.clock()

    async def done(self) -> frozenset[int]:
        return await self.step.done_units()

    async def total(self, count: int) -> None:
        await self.step.set_total(count)

    async def mark(self, index: int) -> None:
        async with self.step.transaction() as connection:
            await self.step.mark_unit(connection, index)
        if self.clock() - self.reported_until >= GPU_REPORT_SECONDS:
            await self.report()

    async def report(self) -> None:
        now = self.clock()
        await report_gpu_seconds(self.step, now - self.reported_until, self.gpu)
        self.reported_until = now

    async def should_stop(self) -> bool:
        return await self.step.should_stop()


async def score_tiles(
    slide: SlideImage,
    scorer: Scorer,
    store: ResultStore,
    prefix: str,
    progress: Progress,
    max_tiles: int = MAX_TILES,
) -> int:
    tissue = slide.tissue()
    tiles = planned_tiles(tissue)
    if len(tiles) > max_tiles:
        raise StepFailedError(TOO_LARGE)
    await progress.total(len(tiles))
    done = await progress.done()
    ran = 0
    for index, (left, top) in enumerate(tiles):
        if index in done:
            continue
        if await progress.should_stop():
            raise JobStoppedError
        cells = score_tile(slide.reader, scorer, tissue, left, top)
        on = tissue[tile_cells(tissue, left, top)]
        await store.put(tile_key(prefix, index), packed(stored_values(cells, on)))
        await progress.mark(index)
        ran += 1
    return ran


async def assembled(slide: SlideImage, store: ResultStore, prefix: str) -> TumorMap:
    tissue = slide.tissue()
    tiles = planned_tiles(tissue)
    values = np.zeros(tissue.shape, np.uint8)
    for index, (left, top) in enumerate(tiles):
        area = tile_cells(tissue, left, top)
        height, width = tissue[area].shape
        values[area] = unpacked(await store.get_packed(tile_key(prefix, index)), width, height)
    return TumorMap(decoded(values), tissue, CELL, len(tiles), len(tiles), 0.0)


async def store_tumor_regions(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    result_set_id: uuid.UUID,
    regions: list[TumorRegion],
) -> int:
    for number, region in enumerate(regions, start=1):
        await connection.execute(
            ADD_TUMOR_REGION,
            {
                "tenant_id": tenant_id,
                "result_set_id": result_set_id,
                "number": number,
                "shape": region.ewkt(),
                "class_index": TUMOR_CLASS_INDEX,
                "score": region.score,
            },
        )
    counted = {"result_set_id": result_set_id, "class_index": TUMOR_CLASS_INDEX}
    stored = int(await connection.scalar(TUMOR_REGIONS, counted) or 0)
    await connection.execute(
        PIN_CLASS,
        {
            "result_set_id": result_set_id,
            "position": TUMOR_CLASS_INDEX,
            "name": TUMOR_CLASS,
            "key": TUMOR_CLASS.casefold(),
            "objects": stored,
        },
    )
    return stored


def region_scorer(job_model: str, scorers: Mapping[str, ClassScorer]) -> ClassScorer:
    scorer = scorers.get(job_model)
    if scorer is None:
        raise StepFailedError(NOT_SERVED)
    return scorer


def tumor_map_workflow(
    open_slide: SlideOpener,
    scorer: Scorer,
    store: ResultStore,
    *,
    gpu: str | None = None,
    max_tiles: int = MAX_TILES,
    region_scorers: Mapping[str, ClassScorer] | None = None,
) -> Workflow:
    regions_by_model = region_scorers or {}

    async def scored(step: StepRun) -> Mapping[str, Any]:
        job = claimed_input(step)
        slide = await open_slide(step.tenant_id, job.slide_id, job.folder)
        prefix = tiles_prefix(step.tenant_id, job.slide_id, step.job_id)
        progress = StepProgress(step, gpu)
        if job.model == MODEL:
            ran = await score_tiles(slide, scorer, store, prefix, progress, max_tiles)
        else:
            chosen = region_scorer(job.model, regions_by_model)
            ran = await score_region_tiles(
                slide.reader, slide.tissue(), slide.mpp, chosen, store, prefix, progress, max_tiles
            )
        await progress.report()
        return {"ran": ran}

    async def stored(step: StepRun) -> Mapping[str, Any]:
        job = claimed_input(step)
        slide = await open_slide(step.tenant_id, job.slide_id, job.folder)
        tiles = tiles_prefix(step.tenant_id, job.slide_id, step.job_id)
        prefix = result_set_prefix(step.tenant_id, job.slide_id, job.result_set_id)
        model = region_map_of(job.model)
        if model is None:
            tumor_map = await assembled(slide, store, tiles)
            regions = tumor_regions(
                tumor_map.probability, tumor_map.cell, slide.width, slide.height
            )

            async def place(connection: AsyncConnection) -> int:
                return await store_tumor_regions(
                    connection, step.tenant_id, job.result_set_id, regions
                )
        else:
            tissue = slide.tissue()
            values = await assembled_classes(tissue, model, store, tiles)
            tumor_map = heat_map(values, tissue, model)
            by_class = class_regions(values, tissue, model, slide.width, slide.height)

            async def place(connection: AsyncConnection) -> int:
                return await store_class_regions(
                    connection, step.tenant_id, job.result_set_id, model, by_class
                )

        keys = await store_tumor_map(store, tumor_map, prefix, slide.mpp, slide.level_count)
        async with step.transaction() as connection:
            placed = await place(connection)
            await connection.execute(SEAL_RESULT, {"job_id": step.job_id})
        return {"objects": len(keys), "tiles": tumor_map.tiles, "regions": placed}

    return workflow({SCORED: scored, STORED: stored})
