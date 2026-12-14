import math
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum
from typing import Annotated, Any, cast

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.blinding import ai_hidden_on
from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.model_catalogue import (
    BY_NAME,
    ESTIMATE_DOLLARS_PER_SECOND,
    CatalogueModel,
    throughput,
)
from parfocal_api.model_run_errors import ModelNotFoundError, SlideNotInProjectError
from parfocal_api.model_runs import measured_seconds
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal
from parfocal_api.projects import visible
from parfocal_api.run_area import flagged_cells, latest_tumor_map
from parfocal_api.slide_coverage import BASE_CELL, readable_slide
from parfocal_api.slide_tissue import MaskImage, TissueMaskUnreadableError, read_mask
from parfocal_common.ingest import slide_prefix
from parfocal_common.object_store import StorageError

MAX_SLIDES = 200
SQUARE_MICRONS_PER_SQUARE_MM = 1_000_000
CELL_MODEL_MPP = 0.25
CORE_MODEL_PX = 1536


class EstimateGap(StrEnum):
    NO_RATE = "no-rate"
    NO_SCALE = "no-scale"
    NO_TISSUE_MASK = "no-tissue-mask"
    NO_TUMOR_MAP = "no-tumor-map"
    NO_TUMOR_AREA = "no-tumor-area"
    NO_AREA_TISSUE = "no-area-tissue"


class EstimateArea(StrEnum):
    SLIDE = "slide"
    TUMOR_AREAS = "tumor-areas"
    BOX = "box"


@dataclass(frozen=True)
class Box:
    x: int
    y: int
    width: int
    height: int

    def touches(self, column: int, row: int) -> bool:
        left, top = column * BASE_CELL, row * BASE_CELL
        return (
            left < self.x + self.width
            and left + BASE_CELL > self.x
            and top < self.y + self.height
            and top + BASE_CELL > self.y
        )


type Inside = Callable[[int, int], bool]


class SlideEstimate(BaseModel):
    slide_id: uuid.UUID
    tissue_mm2: float | None
    minutes: int | None
    dollars: float | None
    projected: bool
    unknown_because: EstimateGap | None = None


router = APIRouter(prefix="/api/projects", tags=["model-runs"])


async def stored_mask(store: Store, row: Any, slide_id: uuid.UUID) -> MaskImage | None:
    key = f"{slide_prefix(row.tenant_id, slide_id)}tissue.png"
    try:
        stored = await store.get_object(key)
    except StorageError as error:
        if error.status != 404:
            raise
        return None
    try:
        return read_mask(stored)
    except TissueMaskUnreadableError, ValueError, IndexError:
        return None


def tissue_mm2(mask: MaskImage, mpp_x: float, mpp_y: float, inside: Inside | None = None) -> float:
    cells = sum(
        1
        for top, row in enumerate(mask.cells)
        for left, value in enumerate(row)
        if value != 0 and (inside is None or inside(left, top))
    )
    microns = cells * BASE_CELL * mpp_x * BASE_CELL * mpp_y
    return microns / SQUARE_MICRONS_PER_SQUARE_MM


def core_px(mpp: float) -> int:
    return max(1, round(CORE_MODEL_PX * CELL_MODEL_MPP / mpp))


def spans(start: int, core: int, extent: int | None) -> range:
    first, last = max(0, start) // core, (start + BASE_CELL - 1) // core
    if extent is not None:
        last = min(last, (extent - 1) // core)
    return range(first, last + 1)


def planned_tiles(
    mask: MaskImage, core: int, inside: Inside | None = None, box: Box | None = None
) -> int:
    left0, top0 = (box.x, box.y) if box is not None else (0, 0)
    width, height = (box.width, box.height) if box is not None else (None, None)
    tiles: set[tuple[int, int]] = set()
    for top, row in enumerate(mask.cells):
        for left, value in enumerate(row):
            if value == 0 or (inside is not None and not inside(left, top)):
                continue
            columns = spans(left * BASE_CELL - left0, core, width)
            rows = spans(top * BASE_CELL - top0, core, height)
            tiles.update((column, line) for line in rows for column in columns)
    return len(tiles)


def unknown(slide_id: uuid.UUID, because: EstimateGap) -> SlideEstimate:
    return SlideEstimate(
        slide_id=slide_id,
        tissue_mm2=None,
        minutes=None,
        dollars=None,
        projected=True,
        unknown_because=because,
    )


def flagged_inside(flagged: list[bytes]) -> Inside:
    def inside(column: int, row: int) -> bool:
        return row < len(flagged) and column < len(flagged[row]) and flagged[row][column] != 0

    return inside


def estimate_of(
    slide_id: uuid.UUID,
    model: CatalogueModel,
    mask: MaskImage | None,
    row: Any,
    measured_minutes: int | None,
    inside: Inside | None = None,
    box: Box | None = None,
) -> SlideEstimate:
    rate = model.projected_seconds_per_mm2
    if rate is None:
        return unknown(slide_id, EstimateGap.NO_RATE)
    if not (row.mpp_x and row.mpp_y):
        return unknown(slide_id, EstimateGap.NO_SCALE)
    if mask is None:
        return unknown(slide_id, EstimateGap.NO_TISSUE_MASK)
    whole = tissue_mm2(mask, row.mpp_x, row.mpp_y)
    seconds = rate * whole if measured_minutes is None else measured_minutes * 60
    area = whole
    if inside is not None:
        area = tissue_mm2(mask, row.mpp_x, row.mpp_y, inside)
        if area <= 0:
            return unknown(slide_id, EstimateGap.NO_AREA_TISSUE)
        core = core_px(row.mpp_x)
        seconds *= planned_tiles(mask, core, inside, box) / planned_tiles(mask, core)
    return SlideEstimate(
        slide_id=slide_id,
        tissue_mm2=round(area, 2),
        minutes=max(1, math.ceil(seconds / 60)),
        dollars=round(seconds * ESTIMATE_DOLLARS_PER_SECOND, 4),
        projected=measured_minutes is None or inside is not None,
    )


async def area_of(
    connection: AsyncConnection,
    principal: Principal,
    store: Store,
    row: Any,
    slide_id: uuid.UUID,
    area: EstimateArea,
    box: Box | None,
) -> Inside | EstimateGap | None:
    if area is EstimateArea.BOX:
        return box.touches if box is not None else EstimateGap.NO_AREA_TISSUE
    if area is EstimateArea.SLIDE:
        return None
    if await ai_hidden_on(connection, principal, row.project_id, slide_id):
        return EstimateGap.NO_TUMOR_MAP
    set_id = await latest_tumor_map(connection, store, row.tenant_id, slide_id)
    flagged = (
        None if set_id is None else await flagged_cells(store, row.tenant_id, slide_id, set_id)
    )
    if flagged is None:
        return EstimateGap.NO_TUMOR_MAP
    if not any(any(line) for line in flagged):
        return EstimateGap.NO_TUMOR_AREA
    return flagged_inside(flagged)


async def measured_minutes(connection: AsyncConnection, model: CatalogueModel) -> int | None:
    rate = throughput(await measured_seconds(connection, model), model.nominal_minutes)
    return rate.minutes_per_slide if rate.measured else None


@router.get(
    "/{project_id}/models/{model_name}/estimates",
    operation_id="estimateModelRun",
    **require(Permission.SEE_SLIDES),
)
async def estimate_model_run(
    project_id: uuid.UUID,
    model_name: str,
    slide_ids: Annotated[list[uuid.UUID], Query(alias="slide_id", max_length=MAX_SLIDES)],
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
    area: EstimateArea = EstimateArea.SLIDE,
    x: Annotated[int | None, Query(ge=0)] = None,
    y: Annotated[int | None, Query(ge=0)] = None,
    width: Annotated[int | None, Query(ge=1)] = None,
    height: Annotated[int | None, Query(ge=1)] = None,
) -> list[SlideEstimate]:
    await visible(connection, principal, project_id)
    model = BY_NAME.get(model_name)
    if model is None:
        raise ModelNotFoundError(f"{model_name!r} is not a Parfocal model")
    measured = await measured_minutes(connection, model)
    sides = (x, y, width, height)
    box = None if any(side is None for side in sides) else Box(*cast("tuple[int, ...]", sides))
    found: list[SlideEstimate] = []
    for slide_id in slide_ids:
        row = await readable_slide(connection, principal, slide_id)
        if row.project_id != project_id:
            raise SlideNotInProjectError
        mask = (
            await stored_mask(store, row, slide_id)
            if row.mpp_x and row.mpp_y and model.projected_seconds_per_mm2 is not None
            else None
        )
        inside = await area_of(connection, principal, store, row, slide_id, area, box)
        if isinstance(inside, EstimateGap):
            found.append(unknown(slide_id, inside))
            continue
        drawn = box if area is EstimateArea.BOX else None
        found.append(estimate_of(slide_id, model, mask, row, measured, inside, drawn))
    return found
