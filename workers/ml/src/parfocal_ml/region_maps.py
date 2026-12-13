import gzip
import uuid
from typing import Protocol

import numpy as np
from numpy.typing import NDArray
from PIL import Image
from skimage.transform import resize
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_common.jobs import JobStoppedError, StepFailedError
from parfocal_common.model_runs import PIN_CLASS
from parfocal_common.region_maps import RegionMapModel
from parfocal_common.result_store import ResultStore
from parfocal_common.tumor_maps import tile_key
from parfocal_ml.tumor_areas import OUTLINE_AT
from parfocal_ml.tumor_map import (
    CELL,
    TILE_CELLS,
    Mask,
    RegionReader,
    Rgb,
    TumorMap,
    planned_tiles,
    tile_cells,
)
from parfocal_ml.tumor_regions import TumorRegion, tumor_regions

MARGIN_CELLS = 2
MARGIN = MARGIN_CELLS * CELL
READ_SIDE = TILE_CELLS * CELL + 2 * MARGIN
GRID_SIDE = TILE_CELLS + 2 * MARGIN_CELLS
STORED_MAX = 255
NO_SCALE = "region-map-no-scale"
TOO_LARGE = "tumor-map-too-large"
ADD_REGION = text(
    "INSERT INTO result_objects "
    "(tenant_id, result_set_id, kind, number, geometry, class_index, score) "
    "SELECT :tenant_id, :result_set_id, 'region', :number, shape, :class_index, :score "
    "FROM (SELECT ST_GeomFromEWKT(:shape) AS shape) AS drawn WHERE ST_IsValid(shape) "
    "ON CONFLICT DO NOTHING"
)
REGIONS_OF_CLASS = text(
    "SELECT count(*) FROM result_objects WHERE result_set_id = :result_set_id "
    "AND kind = 'region' AND class_index = :class_index"
)

type Probabilities = NDArray[np.float32]


class ClassScorer(Protocol):
    def classes(self, rgb: Rgb, mpp: float) -> Probabilities: ...


class TileProgress(Protocol):
    async def done(self) -> frozenset[int]: ...

    async def total(self, count: int) -> None: ...

    async def mark(self, index: int) -> None: ...

    async def should_stop(self) -> bool: ...


def resized_rgb(rgb: Rgb, side: int) -> Rgb:
    if rgb.shape[0] == side and rgb.shape[1] == side:
        return rgb
    image = Image.fromarray(np.ascontiguousarray(rgb))
    return np.asarray(image.resize((side, side), Image.Resampling.BILINEAR), np.uint8)


def model_side(rgb: Rgb, mpp: float, model_mpp: float, least: int) -> int:
    return max(least, round(rgb.shape[0] * mpp / model_mpp))


def area_grid(probabilities: Probabilities) -> Probabilities:
    planes = np.moveaxis(np.asarray(probabilities, np.float32), 0, -1)
    pooled = resize(
        planes, (GRID_SIDE, GRID_SIDE), order=1, anti_aliasing=True, preserve_range=True
    )
    return np.moveaxis(np.asarray(pooled, np.float32), -1, 0)


def nearest_grid(
    probabilities: Probabilities, centres: NDArray[np.float64], side: int
) -> Probabilities:
    cell = side / GRID_SIDE
    cell_centres = (np.arange(GRID_SIDE) + 0.5) * cell
    nearest = np.abs(cell_centres[:, None] - centres[None, :]).argmin(axis=1)
    picked = probabilities[np.ix_(nearest, nearest)]
    return np.moveaxis(np.asarray(picked, np.float32), -1, 0)


def tile_classes(
    reader: RegionReader, scorer: ClassScorer, mpp: float, tissue: Mask, left: int, top: int
) -> NDArray[np.uint8]:
    rgb = reader.read(left * CELL - MARGIN, top * CELL - MARGIN, READ_SIDE, READ_SIDE)
    on = tissue[tile_cells(tissue, left, top)]
    rows, columns = on.shape
    grid = scorer.classes(rgb, mpp)[
        :, MARGIN_CELLS : MARGIN_CELLS + rows, MARGIN_CELLS : MARGIN_CELLS + columns
    ]
    scaled = np.rint(np.clip(grid, 0, 1) * STORED_MAX)
    return np.where(on[None], scaled, 0).astype(np.uint8)


def packed_classes(values: NDArray[np.uint8]) -> bytes:
    return gzip.compress(np.ascontiguousarray(values).tobytes(), 6, mtime=0)


def unpacked_classes(data: bytes, channels: int, width: int, height: int) -> NDArray[np.uint8]:
    return np.frombuffer(gzip.decompress(data), dtype=np.uint8).reshape(channels, height, width)


async def score_region_tiles(
    reader: RegionReader,
    tissue: Mask,
    mpp: float | None,
    scorer: ClassScorer,
    store: ResultStore,
    prefix: str,
    progress: TileProgress,
    max_tiles: int,
) -> int:
    if mpp is None:
        raise StepFailedError(NO_SCALE)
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
        values = tile_classes(reader, scorer, mpp, tissue, left, top)
        await store.put(tile_key(prefix, index), packed_classes(values))
        await progress.mark(index)
        ran += 1
    return ran


async def assembled_classes(
    tissue: Mask, model: RegionMapModel, store: ResultStore, prefix: str
) -> NDArray[np.uint8]:
    channels = len(model.channels)
    values = np.zeros((channels, *tissue.shape), np.uint8)
    for index, (left, top) in enumerate(planned_tiles(tissue)):
        area = tile_cells(tissue, left, top)
        height, width = tissue[area].shape
        data = await store.get_packed(tile_key(prefix, index))
        values[:, area[0], area[1]] = unpacked_classes(data, channels, width, height)
    return values


def heat_map(values: NDArray[np.uint8], tissue: Mask, model: RegionMapModel) -> TumorMap:
    heat = np.zeros(tissue.shape, np.float32)
    for name in model.heat:
        heat += values[model.channels.index(name)].astype(np.float32) / STORED_MAX
    tiles = len(planned_tiles(tissue))
    return TumorMap(np.clip(heat, 0, 1), tissue, CELL, tiles, tiles, 0.0)


def class_regions(
    values: NDArray[np.uint8], tissue: Mask, model: RegionMapModel, width: int, height: int
) -> dict[int, list[TumorRegion]]:
    winners = values.argmax(axis=0)
    regions: dict[int, list[TumorRegion]] = {}
    for position, name in enumerate(model.classes):
        channel = model.channels.index(name)
        inside = (winners == channel) & tissue & (values[channel] > 0)
        probability = values[channel].astype(np.float64) / STORED_MAX
        grid = np.where(inside, np.maximum(probability, OUTLINE_AT), 0.0)
        regions[position] = tumor_regions(grid, CELL, width, height)
    return regions


async def store_class_regions(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    result_set_id: uuid.UUID,
    model: RegionMapModel,
    regions: dict[int, list[TumorRegion]],
) -> int:
    number = 0
    placed = 0
    for position, name in enumerate(model.classes):
        for region in regions.get(position, []):
            number += 1
            await connection.execute(
                ADD_REGION,
                {
                    "tenant_id": tenant_id,
                    "result_set_id": result_set_id,
                    "number": number,
                    "shape": region.ewkt(),
                    "class_index": position,
                    "score": region.score,
                },
            )
        counted = {"result_set_id": result_set_id, "class_index": position}
        stored = int(await connection.scalar(REGIONS_OF_CLASS, counted) or 0)
        await connection.execute(
            PIN_CLASS,
            {
                "result_set_id": result_set_id,
                "position": position,
                "name": name,
                "key": name.casefold(),
                "objects": stored,
            },
        )
        placed += stored
    return placed
