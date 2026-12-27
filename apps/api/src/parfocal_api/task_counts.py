import asyncio
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Path, Query
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotations import author_of
from parfocal_api.audit import AuditAction
from parfocal_api.blinding import sees_whole
from parfocal_api.cell_stain_jobs import queue_edit_stain
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.count_bodies import (
    body_of,
    kept,
    marks_of,
    model_cells_of,
    placed_cells,
    places_inside,
)
from parfocal_api.count_seats import (
    CountSeat,
    NameAPersonError,
    count_row,
    held_count,
    mark_submitted,
    people_on,
    require_measured,
    seat_of,
    seat_to_change,
    whose_count,
)
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal
from parfocal_api.problems import ConflictError, NotFoundError
from parfocal_api.realtime import RealtimeClient
from parfocal_api.review_locks import claim_task
from parfocal_api.review_order import Results
from parfocal_api.review_tasks import audit, code_of
from parfocal_api.stain_counts import (
    MAX_CELL,
    AllStainMarks,
    CountedStain,
    NoCellsToMeasureError,
    SameColoursError,
    StainCount,
    StainCountChange,
    StainCountChangedError,
    StainMark,
    StainMarkChanges,
    StainMarks,
    ask_for_stain,
    check_cells,
    count_told,
    counts_hidden,
    marks_told,
    measurement_of,
    owns,
    readable_set,
)
from parfocal_api.stain_table import whole_numbers
from parfocal_api.tables import (
    CountWay,
    ResultStatus,
    StainStatus,
    review_tasks,
    stain_count_revisions,
    stain_counts,
    stain_marks,
)
from parfocal_api.task_changes import changeable_task
from parfocal_api.task_count_models import (
    CountedCell,
    CountingPerson,
    CountSubmission,
    FinishedCount,
    InsideCells,
    TaskCountState,
)
from parfocal_api.task_notices import tell_all_submitted
from parfocal_api.worklist_events import announce_worklist, task_people
from parfocal_common.result_store import ResultStore
from parfocal_common.stain_counting import Mark, SameStainColoursError, brown_weights

router = APIRouter(
    prefix="/api/review-tasks/{task_id}/slides/{slide_id}/count", tags=["review-tasks"]
)
set_router = APIRouter(prefix="/api/result-sets/{result_set_id}/stain", tags=["result-sets"])

Whose = Annotated[
    uuid.UUID | None,
    Query(description="Whose own count to read. Without it, the reader's own"),
]
READS = require(Permission.SEE_SLIDES)
WRITES = require(Permission.REVIEW, write=True)


class CountNotSubmittedError(ConflictError):
    code = "count-not-submitted"
    title = "This count is not submitted"


async def state_told(
    connection: AsyncConnection,
    principal: Principal,
    seat: CountSeat,
    wanted: uuid.UUID | None = None,
) -> TaskCountState:
    unseated = seat.own and wanted is None and not seat.assigned
    owner = None if unseated else await whose_count(connection, principal, seat, wanted)
    row = None if unseated else await count_row(connection, seat, owner)
    measurement = await measurement_of(connection, seat.result_set.id)
    task = seat.task
    open_task = task.withdrawn_at is None and task.archived_at is None
    locked = row is not None and row.locked_at is not None
    return TaskCountState(
        status=StainStatus(measurement.status) if measurement else None,
        measured=measurement.measured if measurement else None,
        cells=seat.result_set.cell_count or 0,
        brown_outside=measurement.brown_outside if measurement else None,
        count=await count_told(connection, row, seat.start),
        can_change=seat.assigned
        and open_task
        and not locked
        and (not seat.own or owner == seat.me),
        can_lock=open_task and await owns(connection, principal, task.project_id),
        can_measure=seat.assigned and open_task,
        way=seat.settings.way,
        result_set_id=seat.result_set.id,
        user_id=owner,
        submitted_at=row.locked_at if row is not None else None,
        submitted_by=row.locked_by_user_id if row is not None else None,
        waiting_for=seat.waiting,
        people=[
            CountingPerson(user_id=user, submitted_at=submitted)
            for user, submitted in seat.people.items()
        ],
        inside=seat.inside,
        not_countable=row.not_countable if row is not None else None,
    )


@router.get("", operation_id="getTaskCount", **READS)
async def get_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> TaskCountState:
    seat = await seat_of(connection, principal, task_id, slide_id)
    return await state_told(connection, principal, seat, user_id)


@router.post("/measure", operation_id="measureTaskCount", status_code=202, **WRITES)
async def measure_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> TaskCountState:
    seat = await seat_to_change(connection, principal, task_id, slide_id)
    if seat.result_set.status != ResultStatus.READY or not seat.result_set.cell_count:
        raise NoCellsToMeasureError
    await ask_for_stain(connection, principal, seat.result_set)
    return await state_told(connection, principal, seat)


@router.put("/rules", operation_id="changeTaskCount", **WRITES)
async def change_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    change: StainCountChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> StainCount:
    rules = change.rules.rules()
    try:
        brown_weights(rules.hematoxylin, rules.dab)
    except SameStainColoursError as error:
        raise SameColoursError from error
    seat = await seat_to_change(connection, principal, task_id, slide_id)
    await require_measured(connection, seat)
    held = await held_count(connection, seat)
    if held.revision != change.revision:
        raise StainCountChangedError
    values = {"rules": change.rules.model_dump(), "revision": held.revision + 1}
    await connection.execute(
        update(stain_counts).where(stain_counts.c.id == held.id).values(**values)
    )
    await connection.execute(
        insert(stain_count_revisions).values(
            tenant_id=held.tenant_id,
            count_id=held.id,
            changed_by_user_id=author_of(principal),
            **values,
        )
    )
    await audit(
        connection,
        principal,
        AuditAction.TASK_COUNT_CHANGED,
        held.tenant_id,
        task_id,
        {"slide_id": str(slide_id), "revision": values["revision"]},
    )
    return await count_told(connection, await count_row(connection, seat, held.owner_user_id))


@router.get("/marks", operation_id="listTaskCountMarks", **READS)
async def list_task_count_marks(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> AllStainMarks:
    seat = await seat_of(connection, principal, task_id, slide_id)
    owner = await whose_count(connection, principal, seat, user_id)
    return marks_told(await marks_of(connection, await count_row(connection, seat, owner)))


@router.put("/marks", operation_id="changeTaskCountMarks", **WRITES)
async def change_task_count_marks(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    changes: StainMarkChanges,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> StainMarks:
    seat = await seat_to_change(connection, principal, task_id, slide_id)
    await require_measured(connection, seat)
    await check_cells(
        results, seat.result_set, {item.cell for item in changes.marks if item.mark is not None}
    )
    held = await held_count(connection, seat)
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
    given = [
        {
            "tenant_id": held.tenant_id,
            "count_id": held.id,
            "cell_number": item.cell,
            "mark": item.mark,
            "marked_by_user_id": author_of(principal),
        }
        for item in changes.marks
        if item.mark is not None
    ]
    if given:
        writing = upsert(stain_marks).values(given)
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


@router.get("/cells/{cell}", operation_id="getCountedCell", **READS)
async def get_counted_cell(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    cell: Annotated[int, Path(ge=1, le=MAX_CELL)],
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> CountedCell:
    seat = await seat_of(connection, principal, task_id, slide_id)
    owner = await whose_count(connection, principal, seat, user_id)
    row = await count_row(connection, seat, owner)
    found = (
        None
        if row is None
        else (
            await connection.execute(
                select(stain_marks).where(
                    stain_marks.c.count_id == row.id, stain_marks.c.cell_number == cell
                )
            )
        ).one_or_none()
    )
    if found is None:
        return CountedCell(cell=cell, mark=None, marked_by=None, marked_at=None)
    return CountedCell(
        cell=cell,
        mark=Mark(found.mark),
        marked_by=found.marked_by_user_id,
        marked_at=found.updated_at,
    )


@router.get("/inside", operation_id="listCellsInside", **READS)
async def list_cells_inside(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> InsideCells:
    seat = await seat_of(connection, principal, task_id, slide_id)
    if seat.inside is None:
        return InsideCells(cells=None)
    cells = await model_cells_of(results, seat.result_set)
    within = await places_inside(connection, slide_id, seat.inside, cells.xs, cells.ys)
    return InsideCells(cells=sorted(cells.numbers[at] for at in within))


async def submitted_numbers(
    connection: AsyncConnection, store: ResultStore, seat: CountSeat, body: Any
) -> CountedStain:
    cells = await model_cells_of(store, seat.result_set)
    placed = await asyncio.to_thread(placed_cells, cells, body)
    return await whole_numbers(connection, seat.task.slide_id, placed, body, seat.inside)


@router.post("/submit", operation_id="submitTaskCount", **WRITES)
async def submit_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    submission: CountSubmission,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> TaskCountState:
    await claim_task(connection, task_id)
    seat = await seat_to_change(connection, principal, task_id, slide_id)
    reason = submission.not_countable
    if reason is None:
        await require_measured(connection, seat)
    held = await held_count(connection, seat)
    body = await body_of(connection, held, seat.start)
    numbers = (
        None if reason is not None else await submitted_numbers(connection, results, seat, body)
    )
    values: dict[str, Any] = {
        "locked_at": func.now(),
        "locked_by_user_id": seat.me,
        "not_countable": reason,
        "submitted_numbers": None if numbers is None else numbers.model_dump(),
    }
    if held.first_submitted is None:
        values["first_submitted"] = kept(body) | {"not_countable": reason}
    await connection.execute(
        update(stain_counts).where(stain_counts.c.id == held.id).values(**values)
    )
    people = [seat.me] if seat.own and seat.me is not None else list(seat.people)
    await mark_submitted(connection, seat, people, submitted=True)
    await tell_all_submitted(connection, task_id, seat.me)
    if any(edit.density is None for edit in body.edits):
        await queue_edit_stain(connection, held.tenant_id, seat.task.project_id, held.id)
    await audit(
        connection,
        principal,
        AuditAction.TASK_COUNT_SUBMITTED,
        held.tenant_id,
        task_id,
        {
            "slide_id": str(slide_id),
            "way": seat.settings.way.value,
            "countable": reason is None,
        },
    )
    announce_worklist(
        background,
        live,
        held.tenant_id,
        await task_people(connection, task_id),
        task=task_id,
        slide=slide_id,
    )
    return await state_told(
        connection, principal, await seat_of(connection, principal, task_id, slide_id)
    )


@router.post(
    "/reopen", operation_id="reopenTaskCount", **require(Permission.EDIT_PROJECTS, write=True)
)
async def reopen_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    user_id: Annotated[
        uuid.UUID | None, Query(description="Whose own count to open. Not for a shared count")
    ] = None,
) -> TaskCountState:
    await changeable_task(connection, principal, task_id)
    seat = await seat_of(connection, principal, task_id, slide_id)
    owner = None
    if seat.own:
        owner = user_id or (seat.me if seat.assigned else None)
        if owner is None:
            raise NameAPersonError
        if owner not in seat.people:
            raise NotFoundError("This person does not count this slide")
    row = await count_row(connection, seat, owner)
    if row is None or row.locked_at is None:
        raise CountNotSubmittedError
    await connection.execute(
        update(stain_counts)
        .where(stain_counts.c.id == row.id)
        .values(locked_at=None, locked_by_user_id=None, not_countable=None, submitted_numbers=None)
    )
    await mark_submitted(
        connection, seat, list(seat.people) if owner is None else [owner], submitted=False
    )
    await audit(
        connection,
        principal,
        AuditAction.TASK_COUNT_REOPENED,
        row.tenant_id,
        task_id,
        {"slide_id": str(slide_id), "way": seat.settings.way.value},
    )
    announce_worklist(
        background,
        live,
        row.tenant_id,
        await task_people(connection, task_id),
        task=task_id,
        slide=slide_id,
    )
    return await state_told(
        connection, principal, await seat_of(connection, principal, task_id, slide_id)
    )


@set_router.get("/finished-counts", operation_id="listFinishedCounts", **READS)
async def list_finished_counts(
    result_set_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> list[FinishedCount]:
    row = await readable_set(connection, principal, result_set_id)
    if await counts_hidden(connection, principal, row.slide_id):
        return []
    whole = await sees_whole(connection, principal, row.project_id)
    me = author_of(principal)
    found = await connection.execute(
        select(
            stain_counts,
            review_tasks.c.number,
            review_tasks.c.name,
            review_tasks.c.count_settings["way"].astext.label("way"),
        )
        .join(review_tasks, review_tasks.c.id == stain_counts.c.task_id)
        .where(
            stain_counts.c.result_set_id == result_set_id,
            stain_counts.c.locked_at.is_not(None),
            review_tasks.c.archived_at.is_(None),
            review_tasks.c.withdrawn_at.is_(None),
        )
        .order_by(stain_counts.c.locked_at.desc(), stain_counts.c.id)
    )
    told: list[FinishedCount] = []
    people: dict[uuid.UUID, dict[uuid.UUID, Any]] = {}
    for item in found.all():
        if item.task_id not in people:
            people[item.task_id] = await people_on(connection, item.task_id, item.slide_id)
        on_slide = people[item.task_id]
        if not whole and me not in on_slide:
            continue
        way = CountWay(item.way)
        if way is CountWay.OWN and (
            item.owner_user_id not in on_slide or None in on_slide.values()
        ):
            continue
        numbers: dict[str, Any] = item.submitted_numbers or {}
        told.append(
            FinishedCount(
                task_id=item.task_id,
                task_code=code_of(item.number),
                task_name=item.name,
                way=way,
                user_id=item.owner_user_id,
                submitted_at=item.locked_at,
                not_countable=item.not_countable,
                positive=numbers.get("positive", 0),
                negative=numbers.get("negative", 0),
                undefined=numbers.get("undefined", 0),
                positive_share=numbers.get("positive_share"),
                share_low=numbers.get("share_low"),
                share_high=numbers.get("share_high"),
            )
        )
    return told
