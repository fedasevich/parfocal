import asyncio
import csv
import io
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotation_exports import RunNotReadyError
from parfocal_api.audit import AuditAction
from parfocal_api.blinding import ai_shown_on, require_ai_shown
from parfocal_api.class_colours import colour_of, project_colours
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.csv_safe import cell_safe
from parfocal_api.evaluation import UNCLASSIFIED, EvaluationHiddenError
from parfocal_api.permissions import Permission, require
from parfocal_api.result_set_downloads import SetClass, set_classes, stem_of
from parfocal_api.result_sets import audit, set_row
from parfocal_api.review_order import (
    ResultFilesMissingError,
    ResultFilesUnreadableError,
    Results,
)
from parfocal_api.review_tasks import readable_task
from parfocal_api.tables import (
    ResultObjectKind,
    ResultStatus,
    result_objects,
    result_sets,
    review_task_slides,
    slides,
)
from parfocal_common.cell_chunks import ChunkError
from parfocal_common.chunk_store import read_summary
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import MissingObjectError, ResultStore

SQUARE_MICRONS_PER_MM2 = 1_000_000
PARALLEL_SUMMARIES = 4
GRID = 64
NO_PIXEL_SIZE = "No pixel size is known for this slide, so it has no values in mm2"
CSV_START = ("slide", "region", "region_class", "area_mm2", "cells")
CSV_END = ("cells_per_mm2", "note", "slide_id", "result_set_id")
CSV_RESPONSE: dict[int | str, dict[str, Any]] = {
    200: {
        "description": "One row per region",
        "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
    }
}

CELLS_INSIDE = text(
    "WITH regions AS MATERIALIZED ("
    "SELECT number, geometry, ST_XMin(geometry) AS x1, ST_YMin(geometry) AS y1, "
    "ST_XMax(geometry) AS x2, ST_YMax(geometry) AS y2 FROM result_objects "
    "WHERE result_set_id = :set_id AND kind = 'region'), "
    "reach AS (SELECT min(x1) AS x1, min(y1) AS y1, max(x2) AS x2, max(y2) AS y2, "
    "greatest(max(x2) - min(x1), max(y2) - min(y1), 1) / :grid AS side FROM regions), "
    "cells AS MATERIALIZED ("
    "SELECT given.place, given.class, ST_SetSRID(ST_MakePoint(given.x, given.y), 0) AS centre, "
    "floor((given.x - reach.x1) / reach.side)::int AS across, "
    "floor((given.y - reach.y1) / reach.side)::int AS down "
    "FROM reach, unnest(CAST(:xs AS real[]), CAST(:ys AS real[]), CAST(:classes AS smallint[])) "
    "WITH ORDINALITY AS given(x, y, class, place) "
    "WHERE given.x BETWEEN reach.x1 AND reach.x2 AND given.y BETWEEN reach.y1 AND reach.y2), "
    "squares AS MATERIALIZED ("
    "SELECT regions.number, regions.geometry, across, down FROM reach, regions, "
    "generate_series(floor((regions.x1 - reach.x1) / reach.side)::int, "
    "floor((regions.x2 - reach.x1) / reach.side)::int) AS across, "
    "generate_series(floor((regions.y1 - reach.y1) / reach.side)::int, "
    "floor((regions.y2 - reach.y1) / reach.side)::int) AS down), "
    "hits AS MATERIALIZED (SELECT squares.number, cells.place, cells.class "
    "FROM squares JOIN cells USING (across, down) "
    "WHERE ST_Contains(squares.geometry, cells.centre)) "
    "SELECT number, class, count(*) AS cells FROM hits GROUP BY number, class "
    "UNION ALL SELECT NULL, class, count(DISTINCT place) FROM hits GROUP BY class"
)

INSIDE_MEANING = (
    "Cells whose centre lies inside the region. A centre in a hole or exactly on the outline "
    "is not inside. A cell in two overlapping regions counts in both. Null when the result "
    "has no cells."
)


class CellClass(BaseModel):
    name: str
    colour: str


class Measured(BaseModel):
    area_mm2: float | None = Field(
        description="Area without holes. Null when the slide has no known pixel size"
    )
    cells: int | None = Field(description=INSIDE_MEANING)
    cells_by_class: list[int] = Field(description="In the order of the classes listed")
    cells_per_mm2: float | None


class RegionMeasurement(Measured):
    object: str
    number: int
    class_name: str | None
    colour: str | None
    x: float = Field(description="Left of the region in slide pixels")
    y: float = Field(description="Top of the region in slide pixels")
    width: float
    height: float


class SlideMeasurements(BaseModel):
    slide_id: uuid.UUID
    slide_label: str
    result_set_id: uuid.UUID
    pixel_size_known: bool
    regions: list[RegionMeasurement]
    total: Measured = Field(
        description="Overlapping regions count once here, in the area and in the cells"
    )


class RegionMeasurements(BaseModel):
    classes: list[CellClass] = Field(
        description="The cell classes, most cells first. Empty while the AI's class is hidden"
    )
    slides: list[SlideMeasurements]
    total: Measured


@dataclass(frozen=True)
class Source:
    set_id: uuid.UUID
    tenant_id: uuid.UUID
    project_id: uuid.UUID
    slide_id: uuid.UUID
    label: str
    cell_count: int
    mm2_per_pixel: float | None


@dataclass(frozen=True)
class Raw:
    source: Source
    classes: dict[int, SetClass]
    regions: list[Any]
    union: float
    inside: dict[int | None, dict[str, int]]


async def sources_of(
    connection: AsyncConnection, set_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, Source]:
    rows = await connection.execute(
        select(
            result_sets.c.id,
            result_sets.c.tenant_id,
            result_sets.c.project_id,
            result_sets.c.slide_id,
            result_sets.c.cell_count,
            slides.c.label,
            slides.c.mpp_x,
            slides.c.mpp_y,
        )
        .join(slides, slides.c.id == result_sets.c.slide_id)
        .where(result_sets.c.id.in_(set_ids))
    )
    return {
        row.id: Source(
            row.id,
            row.tenant_id,
            row.project_id,
            row.slide_id,
            row.label or "",
            row.cell_count,
            pixel_area(row.mpp_x, row.mpp_y),
        )
        for row in rows
    }


def pixel_area(mpp_x: float | None, mpp_y: float | None) -> float | None:
    if not mpp_x or mpp_x <= 0:
        return None
    return mpp_x * (mpp_y if mpp_y and mpp_y > 0 else mpp_x) / SQUARE_MICRONS_PER_MM2


async def regions_of(connection: AsyncConnection, set_id: uuid.UUID) -> tuple[list[Any], float]:
    mine = (
        result_objects.c.result_set_id == set_id,
        result_objects.c.kind == ResultObjectKind.REGION,
    )
    rows = list(
        await connection.execute(
            select(
                result_objects.c.number,
                result_objects.c.class_index,
                func.ST_Area(result_objects.c.geometry).label("area"),
                func.ST_XMin(result_objects.c.geometry).label("x1"),
                func.ST_YMin(result_objects.c.geometry).label("y1"),
                func.ST_XMax(result_objects.c.geometry).label("x2"),
                func.ST_YMax(result_objects.c.geometry).label("y2"),
            )
            .where(*mine)
            .order_by(result_objects.c.number)
        )
    )
    if len(rows) < 2:
        return rows, sum(row.area for row in rows)
    union = await connection.scalar(
        select(func.ST_Area(func.ST_Union(result_objects.c.geometry))).where(*mine)
    )
    return rows, float(union or 0)


async def summary_arrays(
    store: ResultStore, source: Source
) -> tuple[list[float], list[float], list[int]]:
    prefix = result_set_prefix(source.tenant_id, source.slide_id, source.set_id)
    try:
        summary = await read_summary(store, prefix)
    except MissingObjectError as error:
        raise ResultFilesMissingError from error
    except ChunkError as error:
        raise ResultFilesUnreadableError from error
    held = summary.arrays
    return await asyncio.to_thread(lambda: (list(held["x"]), list(held["y"]), list(held["class"])))


async def cells_inside(
    connection: AsyncConnection,
    source: Source,
    arrays: tuple[list[float], list[float], list[int]],
    classes: Mapping[int, SetClass],
) -> dict[int | None, dict[str, int]]:
    xs, ys, indices = arrays
    found: dict[int | None, dict[str, int]] = {None: {}}
    rows = await connection.execute(
        CELLS_INSIDE,
        {"set_id": source.set_id, "xs": xs, "ys": ys, "classes": indices, "grid": GRID},
    )
    for number, index, cells in rows:
        named = classes.get(index)
        name = UNCLASSIFIED if named is None else named.name
        per_class = found.setdefault(number, {})
        per_class[name] = per_class.get(name, 0) + cells
    return found


async def measure(
    connection: AsyncConnection,
    store: ResultStore,
    set_ids: Sequence[uuid.UUID],
    *,
    claim_shown: bool = True,
) -> RegionMeasurements:
    known = await sources_of(connection, set_ids)
    sources = [known[set_id] for set_id in set_ids if set_id in known]
    outlined = {source.set_id: await regions_of(connection, source.set_id) for source in sources}
    gate = asyncio.Semaphore(PARALLEL_SUMMARIES)
    reads: dict[uuid.UUID, asyncio.Task[tuple[list[float], list[float], list[int]]]] = {}

    async def read(source: Source) -> tuple[list[float], list[float], list[int]]:
        async with gate:
            return await summary_arrays(store, source)

    raw: list[Raw] = []
    try:
        for source in sources:
            if source.cell_count and outlined[source.set_id][0]:
                reads[source.set_id] = asyncio.create_task(read(source))
        for source in sources:
            regions, union = outlined[source.set_id]
            classes = await set_classes(connection, source.set_id, source.project_id)
            task = reads.pop(source.set_id, None)
            inside: dict[int | None, dict[str, int]] = (
                {None: {}}
                if task is None
                else await cells_inside(connection, source, await task, classes)
            )
            raw.append(Raw(source, classes, regions, union, inside))
    finally:
        for task in reads.values():
            task.cancel()
        await asyncio.gather(*reads.values(), return_exceptions=True)
    colours = await project_colours(connection, sources[0].project_id) if sources else {}
    listed = cell_classes(raw, colours) if claim_shown else []
    shown = [slide_measurements(item, listed, claim_shown=claim_shown) for item in raw]
    return RegionMeasurements(classes=listed, slides=shown, total=task_total(shown, len(listed)))


def cell_classes(raw: Sequence[Raw], colours: dict[str, str]) -> list[CellClass]:
    counts: dict[str, int] = {}
    painted: dict[str, str] = {}
    for item in raw:
        painted |= {found.name: found.colour for found in item.classes.values()}
        for name, cells in item.inside[None].items():
            counts[name] = counts.get(name, 0) + cells
    ordered = sorted(counts, key=lambda name: (name == UNCLASSIFIED, -counts[name], name))
    return [
        CellClass(name=name, colour=painted.get(name) or colour_of(name, colours))
        for name in ordered
    ]


def measured(
    area: float, scale: float | None, inside: dict[str, int] | None, listed: Sequence[CellClass]
) -> Measured:
    cells = None if inside is None else sum(inside.values())
    mm2 = None if scale is None else area * scale
    return Measured(
        area_mm2=None if mm2 is None else round(mm2, 6),
        cells=cells,
        cells_by_class=[] if inside is None else [inside.get(item.name, 0) for item in listed],
        cells_per_mm2=None if cells is None or not mm2 else round(cells / mm2, 2),
    )


def slide_measurements(
    item: Raw, listed: Sequence[CellClass], *, claim_shown: bool
) -> SlideMeasurements:
    source = item.source
    has_cells = source.cell_count > 0

    def inside(number: int | None) -> dict[str, int] | None:
        return item.inside.get(number, {}) if has_cells else None

    def region(row: Any) -> RegionMeasurement:
        named = item.classes.get(row.class_index) if claim_shown else None
        return RegionMeasurement(
            object=ObjectId(Letter.REGION, row.number).text(ascii=True),
            number=row.number,
            class_name=named.name if named else None,
            colour=named.colour if named else None,
            x=row.x1,
            y=row.y1,
            width=row.x2 - row.x1,
            height=row.y2 - row.y1,
            **measured(row.area, source.mm2_per_pixel, inside(row.number), listed).model_dump(),
        )

    return SlideMeasurements(
        slide_id=source.slide_id,
        slide_label=source.label,
        result_set_id=source.set_id,
        pixel_size_known=source.mm2_per_pixel is not None,
        regions=[region(row) for row in item.regions],
        total=measured(item.union, source.mm2_per_pixel, inside(None), listed),
    )


def task_total(shown: Sequence[SlideMeasurements], classes: int) -> Measured:
    counted = [slide.total for slide in shown if slide.regions]
    areas = [total.area_mm2 for total in counted if total.area_mm2 is not None]
    cells = [total.cells for total in counted if total.cells is not None]
    area = sum(areas) if counted and len(areas) == len(counted) else None
    every = sum(cells) if cells else None
    dense = every is not None and area and len(cells) == len(counted)
    return Measured(
        area_mm2=None if area is None else round(area, 6),
        cells=every,
        cells_by_class=[
            sum(total.cells_by_class[at] for total in counted if total.cells_by_class)
            for at in range(classes)
        ],
        cells_per_mm2=round(every / area, 2) if dense and every is not None and area else None,
    )


def as_csv(found: RegionMeasurements) -> str:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow([*CSV_START, *(f"cells_{item.name}" for item in found.classes), *CSV_END])
    blanks = [""] * len(found.classes)
    for slide in found.slides:
        for row in slide.regions:
            writer.writerow(
                [
                    cell_safe(slide.slide_label),
                    row.object,
                    cell_safe(row.class_name or ""),
                    "" if row.area_mm2 is None else f"{row.area_mm2:.6f}",
                    "" if row.cells is None else row.cells,
                    *(row.cells_by_class or blanks),
                    "" if row.cells_per_mm2 is None else f"{row.cells_per_mm2:.2f}",
                    "" if slide.pixel_size_known else NO_PIXEL_SIZE,
                    slide.slide_id,
                    slide.result_set_id,
                ]
            )
    return out.getvalue()


def csv_file(found: RegionMeasurements, stem: str) -> Response:
    return Response(
        as_csv(found),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{stem}-regions.csv"',
            "X-Content-Type-Options": "nosniff",
        },
    )


router = APIRouter(tags=["result-sets"])


async def of_one_set(
    set_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection, results: Results
) -> tuple[Any, RegionMeasurements]:
    row = await set_row(connection, principal, set_id)
    await require_ai_shown(connection, principal, row.project_id, row.slide_id)
    if row.status != ResultStatus.READY:
        raise RunNotReadyError
    shown = await ai_shown_on(connection, principal, row.project_id, row.slide_id)
    return row, await measure(connection, results, [set_id], claim_shown=shown.claim)


async def of_task(
    task_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection, results: Results
) -> tuple[Any, RegionMeasurements]:
    task, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise EvaluationHiddenError
    set_ids = await connection.scalars(
        select(review_task_slides.c.result_set_id)
        .join(slides, slides.c.id == review_task_slides.c.slide_id)
        .where(
            review_task_slides.c.task_id == task_id,
            review_task_slides.c.result_set_id.is_not(None),
        )
        .order_by(slides.c.label, slides.c.id)
    )
    return task, await measure(connection, results, list(set_ids))


@router.get(
    "/api/result-sets/{result_set_id}/region-measurements",
    operation_id="getRegionMeasurements",
    **require(Permission.SEE_SLIDES),
)
async def get_region_measurements(
    result_set_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> RegionMeasurements:
    _, found = await of_one_set(result_set_id, principal, connection, results)
    return found


@router.get(
    "/api/result-sets/{result_set_id}/region-measurements.csv",
    operation_id="downloadRegionMeasurements",
    response_class=Response,
    responses=CSV_RESPONSE,
    **require(Permission.SEE_SLIDES),
)
async def download_region_measurements(
    result_set_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> Response:
    row, found = await of_one_set(result_set_id, principal, connection, results)
    await audit(
        connection,
        principal,
        AuditAction.RESULT_SET_DOWNLOADED,
        row.tenant_id,
        result_set_id,
        {"slide_id": str(row.slide_id), "format": "regions.csv"},
    )
    return csv_file(found, stem_of(found.slides[0].slide_label, row.name))


@router.get(
    "/api/review-tasks/{task_id}/region-measurements",
    operation_id="getTaskRegionMeasurements",
    **require(Permission.SEE_SLIDES),
)
async def get_task_region_measurements(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> RegionMeasurements:
    _, found = await of_task(task_id, principal, connection, results)
    return found


@router.get(
    "/api/review-tasks/{task_id}/region-measurements.csv",
    operation_id="downloadTaskRegionMeasurements",
    response_class=Response,
    responses=CSV_RESPONSE,
    **require(Permission.SEE_SLIDES),
)
async def download_task_region_measurements(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> Response:
    task, found = await of_task(task_id, principal, connection, results)
    return csv_file(found, stem_of(task.name))
