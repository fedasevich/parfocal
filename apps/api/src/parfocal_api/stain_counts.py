import asyncio
import uuid
from collections.abc import Mapping
from datetime import datetime
from typing import Annotated, Any, NoReturn, Self

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import Select, func, select
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotations import author_of, drawable_slide
from parfocal_api.blinding import require_ai_shown
from parfocal_api.cell_stain_jobs import queue_stain
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.count_bodies import marks_of
from parfocal_api.permissions import Grant, Permission, require
from parfocal_api.principals import Principal
from parfocal_api.problems import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from parfocal_api.project_access import project_grant
from parfocal_api.result_sets import set_row
from parfocal_api.review_order import Results
from parfocal_api.stain_rules import StainNotMeasuredError, StainRules
from parfocal_api.tables import (
    CountWay,
    ResultStatus,
    StainStatus,
    TaskKind,
    review_assignments,
    review_tasks,
    stain_count_revisions,
    stain_counts,
    stain_measurements,
)
from parfocal_common.cell_stain import stain_key
from parfocal_common.chunk_store import read_summary
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import MissingObjectError, ResultStore
from parfocal_common.stain_counting import (
    CellState,
    Mark,
    StainNumbers,
)

MAX_MARKS = 5_000
MAX_CELL = 2**32 - 1
STAIN_TYPE = "application/vnd.parfocal.cell-stain"
STAIN_RESPONSE: dict[int | str, dict[str, Any]] = {
    200: {
        "description": "The mean optical density of every cell, sent gzip-encoded",
        "content": {STAIN_TYPE: {"schema": {"type": "string", "format": "binary"}}},
    }
}


class NoCellsToMeasureError(ConflictError):
    code = "no-cells-to-measure"
    title = "This result set has no cells to measure"


class StainCountChangedError(ConflictError):
    code = "stain-count-changed"
    title = "Someone else changed this count. Load it again"


class CountingMovedError(ConflictError):
    code = "counting-moved-to-tasks"
    title = "Cells are counted in a counting task now. This count can only be read"


class OtherCountHiddenError(ForbiddenError):
    code = "other-count-hidden"
    title = "Other counts of this slide stay hidden until everyone has submitted"


class UnknownCellError(NotFoundError):
    code = "no-such-cell"
    title = "This result set has no cell with that number"


class SameColoursError(BadRequestError):
    code = "stain-colours-too-alike"
    title = "The two stain colors are too alike to tell apart"


class StainCount(BaseModel):
    revision: int = Field(description="0 while nobody has changed the start values")
    rules: StainRules
    changed_by_user_id: uuid.UUID | None
    changed_at: datetime | None
    locked_at: datetime | None
    locked_by_user_id: uuid.UUID | None


class CellStainState(BaseModel):
    status: StainStatus | None = Field(description="Null until someone asks for the measurement")
    measured: int | None
    cells: int
    brown_outside: float | None = Field(
        description="Share of clearly brown tissue that lies outside every cell, near the cells"
    )
    count: StainCount
    can_change: bool
    can_lock: bool
    can_measure: bool = Field(
        default=False, description="Whether the reader may ask for the measurement"
    )
    count_hidden: bool = Field(
        default=False,
        description="True while the reader has an open count of their own on this slide. "
        "The count then shows the start values",
    )


class StainCountChange(BaseModel):
    revision: Annotated[int, Field(ge=0)]
    rules: StainRules


class StainLock(BaseModel):
    locked: bool


class StainMark(BaseModel):
    cell: Annotated[int, Field(ge=1, le=MAX_CELL)]
    mark: Mark | None = Field(description="Null takes the mark away, so the cutoff decides again")


class StainMarks(BaseModel):
    marks: Annotated[list[StainMark], Field(max_length=MAX_MARKS)]


class StainMarkChanges(BaseModel):
    marks: Annotated[list[StainMark], Field(min_length=1, max_length=MAX_MARKS)]

    @model_validator(mode="after")
    def one_per_cell(self) -> Self:
        if len({item.cell for item in self.marks}) != len(self.marks):
            raise ValueError("A cell appears once")
        return self


class AllStainMarks(BaseModel):
    negative: list[int]
    undefined: list[int]
    positive: list[int]
    left_out: list[int]


class CountedStain(BaseModel):
    positive: int
    negative: int
    undefined: int = Field(description="Neither positive nor negative, and not in the share")
    weak: int | None
    moderate: int | None
    strong: int | None
    left_out: int
    unmeasured: int
    positive_share: float | None = Field(
        description="Positive cells of all positive and negative ones. Null when there are none"
    )
    h_score: float | None = Field(description="0 to 300, only with three cutoffs")
    share_low: float | None = Field(
        default=None, description="The share if every undefined cell were negative"
    )
    share_high: float | None = Field(
        default=None, description="The share if every undefined cell were positive"
    )


def counted(numbers: StainNumbers, *, graded: bool) -> CountedStain:
    counts = numbers.counts
    decidable = numbers.positive + numbers.negative + numbers.undefined
    return CountedStain(
        positive=numbers.positive,
        negative=numbers.negative,
        undefined=numbers.undefined,
        weak=counts[CellState.WEAK] if graded else None,
        moderate=counts[CellState.MODERATE] if graded else None,
        strong=counts[CellState.STRONG] if graded else None,
        left_out=counts[CellState.LEFT_OUT],
        unmeasured=counts[CellState.UNMEASURED],
        positive_share=numbers.positive_share,
        h_score=numbers.h_score,
        share_low=numbers.positive / decidable if decidable else None,
        share_high=(numbers.positive + numbers.undefined) / decidable if decidable else None,
    )


async def shared_count(connection: AsyncConnection, set_id: uuid.UUID) -> Any:
    return (
        await connection.execute(
            select(stain_counts).where(
                stain_counts.c.result_set_id == set_id,
                stain_counts.c.task_id.is_(None),
                stain_counts.c.owner_user_id.is_(None),
            )
        )
    ).one_or_none()


async def count_told(
    connection: AsyncConnection, row: Any, start: StainRules | None = None
) -> StainCount:
    if row is None:
        return StainCount(
            revision=0,
            rules=start or StainRules(),
            changed_by_user_id=None,
            changed_at=None,
            locked_at=None,
            locked_by_user_id=None,
        )
    last = (
        await connection.execute(
            select(
                stain_count_revisions.c.changed_by_user_id, stain_count_revisions.c.created_at
            ).where(
                stain_count_revisions.c.count_id == row.id,
                stain_count_revisions.c.revision == row.revision,
            )
        )
    ).one_or_none()
    return StainCount(
        revision=row.revision,
        rules=StainRules.model_validate(row.rules),
        changed_by_user_id=last.changed_by_user_id if last else None,
        changed_at=last.created_at if last else None,
        locked_at=row.locked_at,
        locked_by_user_id=row.locked_by_user_id,
    )


def marks_told(marks: Mapping[int, Mark]) -> AllStainMarks:
    def cells(wanted: Mark) -> list[int]:
        return sorted(cell for cell, mark in marks.items() if mark is wanted)

    return AllStainMarks(
        negative=cells(Mark.NEGATIVE),
        undefined=cells(Mark.UNDEFINED),
        positive=cells(Mark.POSITIVE),
        left_out=cells(Mark.LEFT_OUT),
    )


def own_counts_open(user_id: uuid.UUID | None, slide_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    return (
        select(review_assignments.c.task_id)
        .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
        .where(
            review_assignments.c.user_id == user_id,
            review_assignments.c.slide_id == slide_id,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.submitted_at.is_(None),
            review_tasks.c.kind == TaskKind.COUNT,
            review_tasks.c.count_settings["way"].astext == CountWay.OWN,
            review_tasks.c.archived_at.is_(None),
            review_tasks.c.withdrawn_at.is_(None),
        )
    )


async def counts_hidden(
    connection: AsyncConnection, principal: Principal, slide_id: uuid.UUID
) -> bool:
    mine = author_of(principal)
    if mine is None:
        return False
    return bool(await connection.scalar(select(own_counts_open(mine, slide_id).exists())))


async def require_counts_shown(
    connection: AsyncConnection, principal: Principal, slide_id: uuid.UUID
) -> None:
    if await counts_hidden(connection, principal, slide_id):
        raise OtherCountHiddenError


async def measurement_of(connection: AsyncConnection, set_id: uuid.UUID) -> Any:
    return (
        await connection.execute(
            select(stain_measurements).where(stain_measurements.c.result_set_id == set_id)
        )
    ).one_or_none()


async def readable_set(connection: AsyncConnection, principal: Principal, set_id: uuid.UUID) -> Any:
    row = await set_row(connection, principal, set_id)
    await require_ai_shown(connection, principal, row.project_id, row.slide_id)
    return row


async def countable_set(
    connection: AsyncConnection, principal: Principal, set_id: uuid.UUID
) -> Any:
    row = await readable_set(connection, principal, set_id)
    await drawable_slide(connection, principal, row.slide_id)
    return row


async def may_draw(connection: AsyncConnection, principal: Principal, slide_id: uuid.UUID) -> bool:
    try:
        await drawable_slide(connection, principal, slide_id)
    except ForbiddenError, NotFoundError, ConflictError:
        return False
    return True


async def owns(connection: AsyncConnection, principal: Principal, project_id: uuid.UUID) -> bool:
    grant = await project_grant(connection, principal, project_id, Permission.EDIT_PROJECTS)
    return grant is Grant.ALL


async def state_told(connection: AsyncConnection, principal: Principal, row: Any) -> CellStainState:
    measurement = await measurement_of(connection, row.id)
    hidden = await counts_hidden(connection, principal, row.slide_id)
    count = None if hidden else await shared_count(connection, row.id)
    return CellStainState(
        status=StainStatus(measurement.status) if measurement else None,
        measured=measurement.measured if measurement else None,
        cells=row.cell_count or 0,
        brown_outside=measurement.brown_outside if measurement else None,
        count=await count_told(connection, count),
        can_change=False,
        can_lock=False,
        can_measure=await may_draw(connection, principal, row.slide_id),
        count_hidden=hidden,
    )


async def check_cells(store: ResultStore, row: Any, cells: set[int]) -> None:
    if not cells:
        return
    try:
        summary = await read_summary(store, result_set_prefix(row.tenant_id, row.slide_id, row.id))
    except MissingObjectError as error:
        raise StainNotMeasuredError from error
    if await asyncio.to_thread(cells.difference, summary.numbers()):
        raise UnknownCellError


async def ask_for_stain(connection: AsyncConnection, principal: Principal, row: Any) -> None:
    if row.status != ResultStatus.READY or not row.cell_count:
        raise NoCellsToMeasureError
    values = {"status": StainStatus.QUEUED, "asked_by_user_id": author_of(principal)}
    asked = (
        await connection.execute(
            upsert(stain_measurements)
            .values(tenant_id=row.tenant_id, result_set_id=row.id, **values)
            .on_conflict_do_update(
                index_elements=["tenant_id", "result_set_id"],
                set_={**values, "updated_at": func.now()},
                where=stain_measurements.c.status == StainStatus.FAILED,
            )
            .returning(stain_measurements.c.id)
        )
    ).one_or_none()
    if asked is not None:
        await queue_stain(connection, row.tenant_id, row.project_id, row.id)


router = APIRouter(prefix="/api/result-sets/{result_set_id}/stain", tags=["result-sets"])


@router.get("", operation_id="getCellStain", **require(Permission.SEE_SLIDES))
async def get_cell_stain(
    result_set_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> CellStainState:
    return await state_told(
        connection, principal, await readable_set(connection, principal, result_set_id)
    )


@router.post(
    "",
    operation_id="measureCellStain",
    status_code=202,
    **require(Permission.REVIEW, write=True),
)
async def measure_cell_stain(
    result_set_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> CellStainState:
    row = await countable_set(connection, principal, result_set_id)
    await ask_for_stain(connection, principal, row)
    return await state_told(connection, principal, row)


@router.get(
    "/cells",
    operation_id="getCellStainFile",
    response_class=Response,
    responses=STAIN_RESPONSE,
    **require(Permission.SEE_SLIDES),
)
async def get_cell_stain_file(
    result_set_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> Response:
    row = await readable_set(connection, principal, result_set_id)
    try:
        body = await results.get_packed(
            stain_key(result_set_prefix(row.tenant_id, row.slide_id, row.id))
        )
    except MissingObjectError as error:
        raise StainNotMeasuredError from error
    return Response(
        body,
        media_type=STAIN_TYPE,
        headers={
            "Content-Encoding": "gzip",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=31536000, immutable",
            "ETag": f'"{result_set_id}-stain"',
        },
    )


async def refuse_change(
    connection: AsyncConnection, principal: Principal, set_id: uuid.UUID
) -> NoReturn:
    await countable_set(connection, principal, set_id)
    raise CountingMovedError


@router.put("/count", operation_id="changeStainCount", **require(Permission.REVIEW, write=True))
async def change_stain_count(
    result_set_id: uuid.UUID,
    change: StainCountChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> StainCount:
    await refuse_change(connection, principal, result_set_id)


@router.put("/lock", operation_id="lockStainCount", **require(Permission.EDIT_PROJECTS, write=True))
async def lock_stain_count(
    result_set_id: uuid.UUID,
    lock: StainLock,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> StainCount:
    await refuse_change(connection, principal, result_set_id)


@router.put("/marks", operation_id="changeStainMarks", **require(Permission.REVIEW, write=True))
async def change_stain_marks(
    result_set_id: uuid.UUID,
    changes: StainMarkChanges,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> StainMarks:
    await refuse_change(connection, principal, result_set_id)


@router.get("/marks", operation_id="listStainMarks", **require(Permission.SEE_SLIDES))
async def list_stain_marks(
    result_set_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> AllStainMarks:
    row = await readable_set(connection, principal, result_set_id)
    await require_counts_shown(connection, principal, row.slide_id)
    return marks_told(await marks_of(connection, await shared_count(connection, result_set_id)))
