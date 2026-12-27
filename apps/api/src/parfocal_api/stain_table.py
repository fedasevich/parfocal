import asyncio
import csv
import io
import uuid
from collections import defaultdict
from collections.abc import Sequence
from typing import Any, Literal

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotations import code_of
from parfocal_api.audit import AuditAction
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.count_bodies import (
    CountBody,
    ModelCells,
    PlacedCells,
    body_of,
    model_cells_of,
    placed_cells,
    places_inside,
)
from parfocal_api.csv_safe import cell_safe
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal
from parfocal_api.region_measurements import CSV_RESPONSE, GRID, pixel_area
from parfocal_api.result_set_downloads import stem_of
from parfocal_api.result_sets import audit
from parfocal_api.review_order import Results
from parfocal_api.stain_counts import (
    CountedStain,
    counted,
    readable_set,
    require_counts_shown,
    shared_count,
)
from parfocal_api.stain_rules import StainRules
from parfocal_api.tables import AnnotationKind, slides
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.result_store import ResultStore
from parfocal_common.stain_counting import GRADES, CellState, numbers_from

STATES = tuple(CellState)
RESULT_REGION = "result-region"
REGIONS = (
    "SELECT 'result-region' AS source, number, geometry FROM result_objects "
    "WHERE result_set_id = :set_id AND kind = 'region' "
    "UNION ALL SELECT kind, number, geometry FROM annotations "
    "WHERE slide_id = :slide_id AND task_id IS NULL AND deleted_at IS NULL "
    "AND kind IN ('roi', 'region')"
)
REGION_AREAS = text(
    "SELECT source, number, ST_Area(geometry) AS area FROM (" + REGIONS + ") AS regions "
    "ORDER BY source = 'result-region', source DESC, number"
)
STATES_INSIDE = text(
    "WITH regions AS MATERIALIZED (SELECT source, number, geometry, "
    "ST_XMin(geometry) AS x1, ST_YMin(geometry) AS y1, "
    "ST_XMax(geometry) AS x2, ST_YMax(geometry) AS y2 FROM (" + REGIONS + ") AS found), "
    "reach AS (SELECT min(x1) AS x1, min(y1) AS y1, max(x2) AS x2, max(y2) AS y2, "
    "greatest(max(x2) - min(x1), max(y2) - min(y1), 1) / :grid AS side FROM regions), "
    "cells AS MATERIALIZED ("
    "SELECT given.state, ST_SetSRID(ST_MakePoint(given.x, given.y), 0) AS centre, "
    "floor((given.x - reach.x1) / reach.side)::int AS across, "
    "floor((given.y - reach.y1) / reach.side)::int AS down "
    "FROM reach, unnest(CAST(:xs AS real[]), CAST(:ys AS real[]), CAST(:states AS smallint[])) "
    "AS given(x, y, state) "
    "WHERE given.x BETWEEN reach.x1 AND reach.x2 AND given.y BETWEEN reach.y1 AND reach.y2), "
    "squares AS MATERIALIZED (SELECT source, number, geometry, across, down FROM reach, regions, "
    "generate_series(floor((regions.x1 - reach.x1) / reach.side)::int, "
    "floor((regions.x2 - reach.x1) / reach.side)::int) AS across, "
    "generate_series(floor((regions.y1 - reach.y1) / reach.side)::int, "
    "floor((regions.y2 - reach.y1) / reach.side)::int) AS down) "
    "SELECT source, number, state, count(*) AS cells FROM squares JOIN cells USING (across, down) "
    "WHERE ST_Contains(squares.geometry, cells.centre) GROUP BY source, number, state"
)
CSV_HEAD = (
    "slide",
    "region",
    "area_mm2",
    "positive",
    "negative",
    "undefined",
    "weak",
    "moderate",
    "strong",
    "left_out",
    "not_measured",
    "positive_percent",
    "h_score",
    "counted_cells_per_mm2",
    "positive_cells_per_mm2",
    "cutoffs",
    "undefined_within",
    "cells_set_by_hand",
    "undefined_cells",
    "count_version",
    "locked",
    "lowest_percent",
    "highest_percent",
    "cells_edited",
    "inside",
    "not_countable",
    "counted_by",
)


class StainRow(CountedStain):
    source: Literal["slide", "drawn", "result"]
    object: str | None = Field(description="Null for the whole slide")
    area_mm2: float | None = Field(description="Null without a pixel size and for the whole slide")
    counted_per_mm2: float | None
    positive_per_mm2: float | None


class StainTable(BaseModel):
    slide_label: str
    pixel_size_known: bool
    revision: int
    locked: bool
    rules: StainRules
    set_by_hand: int = Field(description="Cells whose state a person chose")
    inside: list[str] | None = Field(
        default=None, description="Regions the whole row stays inside. Null for the whole slide"
    )
    edited: int = Field(default=0, description="Cells a person added, merged or reshaped")
    not_countable: str | None = None
    whole: StainRow
    regions: list[StainRow] = Field(
        description="Regions drawn on the slide first, then those of the result. "
        "A cell in two overlapping regions counts in both"
    )


def per_mm2(cells: int, area: float | None) -> float | None:
    return round(cells / area, 2) if area else None


async def states_inside(
    connection: AsyncConnection,
    row: Any,
    xs: Sequence[float],
    ys: Sequence[float],
    states: Sequence[CellState],
) -> dict[tuple[str, int], dict[CellState, int]]:
    place = {state: at for at, state in enumerate(STATES)}
    found: defaultdict[tuple[str, int], dict[CellState, int]] = defaultdict(dict)
    rows = await connection.execute(
        STATES_INSIDE,
        {
            "set_id": row.id,
            "slide_id": row.slide_id,
            "grid": GRID,
            "xs": list(xs),
            "ys": list(ys),
            "states": [place[state] for state in states],
        },
    )
    for source, number, state, cells in rows:
        found[source, number][STATES[state]] = cells
    return found


def region_name(source: str, number: int) -> str:
    if source == RESULT_REGION:
        return ObjectId(Letter.REGION, number).text(ascii=True)
    return code_of(AnnotationKind(source), number)


def tallied(states: Sequence[CellState]) -> dict[CellState, int]:
    counts = dict.fromkeys(CellState, 0)
    for state in states:
        counts[state] += 1
    return counts


async def whole_numbers(
    connection: AsyncConnection,
    slide_id: uuid.UUID,
    placed: PlacedCells,
    body: CountBody,
    inside: Sequence[str] | None,
) -> CountedStain:
    states: Sequence[CellState] = placed.states
    if inside is not None:
        within = await places_inside(connection, slide_id, inside, placed.xs, placed.ys)
        states = [state for at, state in enumerate(placed.states) if at in within]
    return counted_stain(tallied(states), body)


def counted_stain(counts: dict[CellState, int], body: CountBody) -> CountedStain:
    graded = len(body.rules.cutoffs) == len(GRADES)
    told = counted(numbers_from(counts, graded=graded), graded=graded)
    if body.not_countable is None:
        return told
    return told.model_copy(
        update={"positive_share": None, "share_low": None, "share_high": None, "h_score": None}
    )


async def stain_table(
    connection: AsyncConnection,
    cells: ModelCells,
    row: Any,
    body: CountBody,
    inside: list[str] | None = None,
) -> StainTable:
    placed = await asyncio.to_thread(placed_cells, cells, body)
    slide = (
        await connection.execute(
            select(slides.c.label, slides.c.mpp_x, slides.c.mpp_y).where(
                slides.c.id == row.slide_id
            )
        )
    ).one()
    scale = pixel_area(slide.mpp_x, slide.mpp_y)
    areas = list(
        await connection.execute(REGION_AREAS, {"set_id": row.id, "slide_id": row.slide_id})
    )
    in_regions = (
        await states_inside(connection, row, placed.xs, placed.ys, placed.states) if areas else {}
    )

    def told(
        source: Literal["slide", "drawn", "result"],
        name: str | None,
        numbers: CountedStain,
        area: float | None,
    ) -> StainRow:
        return StainRow(
            source=source,
            object=name,
            area_mm2=None if area is None else round(area, 6),
            counted_per_mm2=per_mm2(numbers.positive + numbers.negative, area),
            positive_per_mm2=per_mm2(numbers.positive, area),
            **numbers.model_dump(),
        )

    return StainTable(
        slide_label=slide.label or "",
        pixel_size_known=scale is not None,
        revision=body.revision,
        locked=body.locked,
        rules=body.rules,
        set_by_hand=len(body.marks),
        inside=inside,
        edited=len(body.edits),
        not_countable=body.not_countable,
        whole=told(
            "slide",
            None,
            await whole_numbers(connection, row.slide_id, placed, body, inside),
            None,
        ),
        regions=[
            told(
                "result" if item.source == RESULT_REGION else "drawn",
                region_name(item.source, item.number),
                counted_stain(in_regions.get((item.source, item.number), {}), body),
                None if scale is None else item.area * scale,
            )
            for item in areas
        ],
    )


async def shared_table(
    connection: AsyncConnection, principal: Principal, store: ResultStore, row: Any
) -> StainTable:
    await require_counts_shown(connection, principal, row.slide_id)
    count = await shared_count(connection, row.id)
    body = await body_of(connection, count, StainRules())
    return await stain_table(connection, await model_cells_of(store, row), row, body)


def percent(share: float | None) -> float | None:
    return None if share is None else round(100 * share, 2)


def as_csv(tables: Sequence[tuple[str, StainTable]]) -> str:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(CSV_HEAD)
    for person, table, row in (
        (name, told, line) for name, told in tables for line in (told.whole, *told.regions)
    ):
        values = (
            cell_safe(table.slide_label),
            row.object or "whole slide",
            row.area_mm2,
            row.positive,
            row.negative,
            row.undefined,
            row.weak,
            row.moderate,
            row.strong,
            row.left_out,
            row.unmeasured,
            percent(row.positive_share),
            None if row.h_score is None else round(row.h_score, 1),
            row.counted_per_mm2,
            row.positive_per_mm2,
            " ".join(f"{cutoff:g}" for cutoff in table.rules.cutoffs),
            f"{table.rules.undefined:g}",
            table.set_by_hand,
            "not in the percentage",
            table.revision,
            "yes" if table.locked else "no",
            percent(row.share_low),
            percent(row.share_high),
            table.edited,
            None if table.inside is None else cell_safe(", ".join(table.inside)),
            None if table.not_countable is None else cell_safe(table.not_countable),
            cell_safe(person),
        )
        writer.writerow(["" if value is None else value for value in values])
    return out.getvalue()


router = APIRouter(prefix="/api/result-sets/{result_set_id}/stain", tags=["result-sets"])


@router.get("/table", operation_id="getStainTable", **require(Permission.SEE_SLIDES))
async def get_stain_table(
    result_set_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> StainTable:
    row = await readable_set(connection, principal, result_set_id)
    return await shared_table(connection, principal, results, row)


@router.get(
    "/table.csv",
    operation_id="downloadStainTable",
    response_class=Response,
    responses=CSV_RESPONSE,
    **require(Permission.SEE_SLIDES),
)
async def download_stain_table(
    result_set_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> Response:
    row = await readable_set(connection, principal, result_set_id)
    table = await shared_table(connection, principal, results, row)
    await audit(
        connection,
        principal,
        AuditAction.RESULT_SET_DOWNLOADED,
        row.tenant_id,
        result_set_id,
        {"slide_id": str(row.slide_id), "format": "stained-cells.csv"},
    )
    return Response(
        as_csv([("", table)]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": (
                f'attachment; filename="{stem_of(table.slide_label, row.name)}-stained-cells.csv"'
            ),
            "X-Content-Type-Options": "nosniff",
        },
    )
