import asyncio
import uuid
from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Annotated, Any, Self

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotations import author_of, drawable_slide
from parfocal_api.audit import AuditAction
from parfocal_api.blinding import require_ai_shown
from parfocal_api.cell_stain_jobs import queue_stain
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Grant, Permission, require
from parfocal_api.principals import Principal
from parfocal_api.problems import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from parfocal_api.project_access import project_grant
from parfocal_api.result_sets import audit, set_row
from parfocal_api.review_order import Results
from parfocal_api.tables import (
    ResultStatus,
    StainStatus,
    stain_count_revisions,
    stain_counts,
    stain_marks,
    stain_measurements,
)
from parfocal_common.cell_stain import CellStain, stain_key, stain_of
from parfocal_common.chunk_store import read_summary
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import MissingObjectError, ResultStore
from parfocal_common.stain_counting import (
    DAB,
    GRADES,
    HEMATOXYLIN,
    START_CUTOFF,
    START_UNDEFINED,
    CellState,
    CountRules,
    Mark,
    SameStainColoursError,
    StainNumbers,
    brown_weights,
    states_of,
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

Density = Annotated[float, Field(ge=0, le=3, allow_inf_nan=False)]
ClassIndex = Annotated[int, Field(ge=0, le=255)]
Part = Annotated[float, Field(ge=-1, le=3, allow_inf_nan=False)]
StainColour = Annotated[list[Part], Field(min_length=3, max_length=3)]


class StainNotMeasuredError(NotFoundError):
    code = "stain-not-measured"
    title = "The stain of these cells is not measured yet"


class NoCellsToMeasureError(ConflictError):
    code = "no-cells-to-measure"
    title = "This result set has no cells to measure"


class StainCountChangedError(ConflictError):
    code = "stain-count-changed"
    title = "Someone else changed this count. Load it again"


class StainCountLockedError(ConflictError):
    code = "stain-count-locked"
    title = "This count is locked. A project owner can open it again"


class LockingNotAllowedError(ForbiddenError):
    code = "locking-count-not-allowed"
    title = "Only a project owner locks a count or opens it again"


class UnknownCellError(NotFoundError):
    code = "no-such-cell"
    title = "This result set has no cell with that number"


class SameColoursError(BadRequestError):
    code = "stain-colours-too-alike"
    title = "The two stain colors are too alike to tell apart"


class StainRules(BaseModel):
    cutoffs: Annotated[list[Density], Field(min_length=1, max_length=3)] = [START_CUTOFF]
    undefined: Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)] = START_UNDEFINED
    hematoxylin: StainColour = list(HEMATOXYLIN)
    dab: StainColour = list(DAB)
    classes_left_out: Annotated[
        list[Annotated[int, Field(ge=0, le=255)]], Field(max_length=256)
    ] = []

    @model_validator(mode="after")
    def fits_together(self) -> Self:
        if len(self.cutoffs) == 2:
            raise ValueError("A count has one cutoff or three")
        if any(low >= high for low, high in zip(self.cutoffs, self.cutoffs[1:], strict=False)):
            raise ValueError("Each cutoff is higher than the one before")
        if len(self.cutoffs) == len(GRADES) and self.undefined > 0:
            raise ValueError("A count with three cutoffs has no undefined band")
        return self

    def rules(self) -> CountRules:
        return CountRules(
            tuple(self.cutoffs),
            self.undefined,
            (self.hematoxylin[0], self.hematoxylin[1], self.hematoxylin[2]),
            (self.dab[0], self.dab[1], self.dab[2]),
            frozenset(self.classes_left_out),
        )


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
    )


async def shared_count(connection: AsyncConnection, set_id: uuid.UUID) -> Any:
    return (
        await connection.execute(
            select(stain_counts).where(
                stain_counts.c.result_set_id == set_id, stain_counts.c.owner_user_id.is_(None)
            )
        )
    ).one_or_none()


async def count_told(connection: AsyncConnection, row: Any) -> StainCount:
    if row is None:
        return StainCount(
            revision=0,
            rules=StainRules(),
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


async def marks_of(connection: AsyncConnection, row: Any) -> dict[int, Mark]:
    if row is None:
        return {}
    found = await connection.execute(
        select(stain_marks.c.cell_number, stain_marks.c.mark).where(
            stain_marks.c.count_id == row.id
        )
    )
    return {item.cell_number: Mark(item.mark) for item in found}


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
    count = await shared_count(connection, row.id)
    drawing = await may_draw(connection, principal, row.slide_id)
    return CellStainState(
        status=StainStatus(measurement.status) if measurement else None,
        measured=measurement.measured if measurement else None,
        cells=row.cell_count or 0,
        brown_outside=measurement.brown_outside if measurement else None,
        count=await count_told(connection, count),
        can_change=drawing,
        can_lock=drawing and await owns(connection, principal, row.project_id),
    )


async def held_count(
    connection: AsyncConnection, principal: Principal, row: Any, *, open_only: bool = True
) -> Any:
    measurement = await measurement_of(connection, row.id)
    if measurement is None or measurement.status != StainStatus.READY:
        raise StainNotMeasuredError
    if await shared_count(connection, row.id) is None:
        made = (
            await connection.execute(
                upsert(stain_counts)
                .values(
                    tenant_id=row.tenant_id,
                    result_set_id=row.id,
                    revision=0,
                    rules=StainRules().model_dump(),
                )
                .on_conflict_do_nothing()
                .returning(stain_counts.c.id)
            )
        ).one_or_none()
        if made is not None:
            await connection.execute(
                insert(stain_count_revisions).values(
                    tenant_id=row.tenant_id,
                    count_id=made.id,
                    revision=0,
                    rules=StainRules().model_dump(),
                    changed_by_user_id=author_of(principal),
                )
            )
    held = (
        await connection.execute(
            select(stain_counts)
            .where(stain_counts.c.result_set_id == row.id, stain_counts.c.owner_user_id.is_(None))
            .with_for_update()
        )
    ).one()
    if open_only and held.locked_at is not None:
        raise StainCountLockedError
    return held


async def stored_stain(store: ResultStore, row: Any) -> CellStain:
    prefix = result_set_prefix(row.tenant_id, row.slide_id, row.id)
    try:
        body = await store.get(stain_key(prefix))
    except MissingObjectError as error:
        raise StainNotMeasuredError from error
    return await asyncio.to_thread(stain_of, body)


async def cell_states(
    connection: AsyncConnection, store: ResultStore, row: Any
) -> tuple[StainRules, list[CellState], Mapping[str, Sequence[Any]]]:
    count = await shared_count(connection, row.id)
    told = StainRules() if count is None else StainRules.model_validate(count.rules)
    marks = await marks_of(connection, count)
    stain = await stored_stain(store, row)
    summary = await read_summary(store, result_set_prefix(row.tenant_id, row.slide_id, row.id))
    states = await asyncio.to_thread(
        states_of,
        (stain.red, stain.green, stain.blue),
        summary.numbers(),
        summary.arrays["class"],
        marks,
        told.rules(),
    )
    return told, states, summary.arrays


async def check_cells(store: ResultStore, row: Any, cells: set[int]) -> None:
    if not cells:
        return
    try:
        summary = await read_summary(store, result_set_prefix(row.tenant_id, row.slide_id, row.id))
    except MissingObjectError as error:
        raise StainNotMeasuredError from error
    if await asyncio.to_thread(cells.difference, summary.numbers()):
        raise UnknownCellError


def tallied(states: Sequence[CellState]) -> dict[CellState, int]:
    counts = dict.fromkeys(CellState, 0)
    for state in states:
        counts[state] += 1
    return counts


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
    if row.status != ResultStatus.READY or not row.cell_count:
        raise NoCellsToMeasureError
    values = {"status": StainStatus.QUEUED, "asked_by_user_id": author_of(principal)}
    asked = (
        await connection.execute(
            upsert(stain_measurements)
            .values(tenant_id=row.tenant_id, result_set_id=result_set_id, **values)
            .on_conflict_do_update(
                index_elements=["tenant_id", "result_set_id"],
                set_={**values, "updated_at": func.now()},
                where=stain_measurements.c.status == StainStatus.FAILED,
            )
            .returning(stain_measurements.c.id)
        )
    ).one_or_none()
    if asked is not None:
        await queue_stain(connection, row.tenant_id, row.project_id, result_set_id)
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


@router.put("/count", operation_id="changeStainCount", **require(Permission.REVIEW, write=True))
async def change_stain_count(
    result_set_id: uuid.UUID,
    change: StainCountChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> StainCount:
    try:
        brown_weights(change.rules.rules().hematoxylin, change.rules.rules().dab)
    except SameStainColoursError as error:
        raise SameColoursError from error
    row = await countable_set(connection, principal, result_set_id)
    held = await held_count(connection, principal, row)
    if held.revision != change.revision:
        raise StainCountChangedError
    rules = change.rules.model_dump()
    revision = held.revision + 1
    await connection.execute(
        update(stain_counts)
        .where(stain_counts.c.id == held.id)
        .values(rules=rules, revision=revision)
    )
    await connection.execute(
        insert(stain_count_revisions).values(
            tenant_id=row.tenant_id,
            count_id=held.id,
            revision=revision,
            rules=rules,
            changed_by_user_id=author_of(principal),
        )
    )
    await audit(
        connection,
        principal,
        AuditAction.RESULT_SET_CHANGED,
        row.tenant_id,
        result_set_id,
        {"slide_id": str(row.slide_id), "stain_count": revision},
    )
    return await count_told(connection, await shared_count(connection, result_set_id))


@router.put("/lock", operation_id="lockStainCount", **require(Permission.EDIT_PROJECTS, write=True))
async def lock_stain_count(
    result_set_id: uuid.UUID,
    lock: StainLock,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> StainCount:
    row = await countable_set(connection, principal, result_set_id)
    if not await owns(connection, principal, row.project_id):
        raise LockingNotAllowedError
    held = await held_count(connection, principal, row, open_only=False)
    if lock.locked != (held.locked_at is not None):
        await connection.execute(
            update(stain_counts)
            .where(stain_counts.c.id == held.id)
            .values(
                locked_at=func.now() if lock.locked else None,
                locked_by_user_id=author_of(principal) if lock.locked else None,
            )
        )
        await audit(
            connection,
            principal,
            AuditAction.RESULT_SET_CHANGED,
            row.tenant_id,
            result_set_id,
            {"slide_id": str(row.slide_id), "stain_count_locked": lock.locked},
        )
    return await count_told(connection, await shared_count(connection, result_set_id))


@router.get("/marks", operation_id="listStainMarks", **require(Permission.SEE_SLIDES))
async def list_stain_marks(
    result_set_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> AllStainMarks:
    await readable_set(connection, principal, result_set_id)
    marks = await marks_of(connection, await shared_count(connection, result_set_id))

    def cells(wanted: Mark) -> list[int]:
        return sorted(cell for cell, mark in marks.items() if mark is wanted)

    return AllStainMarks(
        negative=cells(Mark.NEGATIVE),
        undefined=cells(Mark.UNDEFINED),
        positive=cells(Mark.POSITIVE),
        left_out=cells(Mark.LEFT_OUT),
    )


@router.put("/marks", operation_id="changeStainMarks", **require(Permission.REVIEW, write=True))
async def change_stain_marks(
    result_set_id: uuid.UUID,
    changes: StainMarkChanges,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> StainMarks:
    row = await countable_set(connection, principal, result_set_id)
    await check_cells(results, row, {item.cell for item in changes.marks if item.mark is not None})
    held = await held_count(connection, principal, row)
    cells = [item.cell for item in changes.marks]
    known = {
        item.cell_number: Mark(item.mark)
        for item in await connection.execute(
            select(stain_marks.c.cell_number, stain_marks.c.mark).where(
                stain_marks.c.count_id == held.id, stain_marks.c.cell_number.in_(cells)
            )
        )
    }
    gone = [item.cell for item in changes.marks if item.mark is None]
    if gone:
        await connection.execute(
            delete(stain_marks).where(
                stain_marks.c.count_id == held.id, stain_marks.c.cell_number.in_(gone)
            )
        )
    kept = [
        {
            "tenant_id": row.tenant_id,
            "count_id": held.id,
            "cell_number": item.cell,
            "mark": item.mark,
            "marked_by_user_id": author_of(principal),
        }
        for item in changes.marks
        if item.mark is not None
    ]
    if kept:
        writing = upsert(stain_marks).values(kept)
        await connection.execute(
            writing.on_conflict_do_update(
                index_elements=["tenant_id", "count_id", "cell_number"],
                set_={
                    "mark": writing.excluded.mark,
                    "marked_by_user_id": writing.excluded.marked_by_user_id,
                    "updated_at": func.now(),
                },
            )
        )
    return StainMarks(marks=[StainMark(cell=cell, mark=known.get(cell)) for cell in cells])
