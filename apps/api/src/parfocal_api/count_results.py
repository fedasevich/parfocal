import asyncio
import uuid
from collections.abc import Sequence
from itertools import combinations
from typing import Annotated

from fastapi import APIRouter, Query, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.count_bodies import (
    CountBody,
    ModelCells,
    body_from,
    body_of,
    model_cells_of,
    model_states,
    placed_cells,
    places_inside,
    states_after_edits,
)
from parfocal_api.count_seats import (
    CountSeat,
    CountsStillOpenError,
    count_row,
    seat_of,
    whose_count,
)
from parfocal_api.problems import ConflictError
from parfocal_api.region_measurements import CSV_RESPONSE
from parfocal_api.result_set_downloads import stem_of
from parfocal_api.result_sets import audit
from parfocal_api.review_order import Results
from parfocal_api.stain_counts import require_counts_shown
from parfocal_api.stain_table import StainTable, as_csv, stain_table, whole_numbers
from parfocal_api.tables import users
from parfocal_api.task_count_models import (
    CountAgreement,
    CountPair,
    PairNumbers,
    PersonCounted,
)
from parfocal_api.task_counts import READS, Whose
from parfocal_common.count_agreement import agreement
from parfocal_common.result_store import ResultStore
from parfocal_common.stain_counting import CellState

router = APIRouter(
    prefix="/api/review-tasks/{task_id}/slides/{slide_id}/count", tags=["review-tasks"]
)


class CountIsSharedError(ConflictError):
    code = "count-is-shared"
    title = "A shared count has nobody to compare with"


async def table_of(
    connection: AsyncConnection, cells: ModelCells, seat: CountSeat, owner: uuid.UUID | None
) -> StainTable:
    body = await body_of(connection, await count_row(connection, seat, owner), seat.start)
    return await stain_table(connection, cells, seat.result_set, body, seat.inside)


@router.get("/table", operation_id="getTaskCountTable", **READS)
async def get_task_count_table(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    user_id: Whose = None,
) -> StainTable:
    seat = await seat_of(connection, principal, task_id, slide_id)
    owner = await whose_count(connection, principal, seat, user_id)
    cells = await model_cells_of(results, seat.result_set)
    return await table_of(connection, cells, seat, owner)


async def names_of(
    connection: AsyncConnection, people: Sequence[uuid.UUID]
) -> dict[uuid.UUID, str]:
    rows = await connection.execute(
        select(users.c.id, users.c.display_name).where(users.c.id.in_(people))
    )
    return {row.id: row.display_name or "" for row in rows}


@router.get(
    "/table.csv",
    operation_id="downloadTaskCountTable",
    response_class=Response,
    responses=CSV_RESPONSE,
    **READS,
)
async def download_task_count_table(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    user_id: Annotated[
        uuid.UUID | None,
        Query(description="Without it, the reader's open count, or everyone once all submitted"),
    ] = None,
) -> Response:
    seat = await seat_of(connection, principal, task_id, slide_id)
    if seat.own and user_id is None and not seat.waiting:
        await require_counts_shown(connection, principal, slide_id)
        owners: list[uuid.UUID | None] = list(seat.people)
    else:
        owners = [await whose_count(connection, principal, seat, user_id)]
    names = await names_of(connection, [owner for owner in owners if owner is not None])
    cells = await model_cells_of(results, seat.result_set)
    tables = [
        ("" if owner is None else names[owner], await table_of(connection, cells, seat, owner))
        for owner in owners
    ]
    await audit(
        connection,
        principal,
        AuditAction.RESULT_SET_DOWNLOADED,
        seat.task.tenant_id,
        seat.result_set.id,
        {"slide_id": str(slide_id), "format": "stained-cells.csv", "task_id": str(task_id)},
    )
    stem = stem_of(tables[0][1].slide_label, seat.result_set.name)
    return Response(
        as_csv(tables),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{stem}-stained-cells.csv"',
            "X-Content-Type-Options": "nosniff",
        },
    )


def doubtful_places(cells: ModelCells, bodies: Sequence[CountBody]) -> set[int]:
    by_hand = {number for body in bodies for number in body.marks} | {
        number for body in bodies for edit in body.edits for number in edit.hides
    }
    found = {at for at, number in enumerate(cells.numbers) if number in by_hand}
    for body in bodies:
        found |= {
            at
            for at, state in enumerate(model_states(cells, body, by_hand=False))
            if state is CellState.UNDEFINED
        }
    return found


def compared(
    first: Sequence[CellState], second: Sequence[CellState], places: Sequence[int]
) -> PairNumbers:
    found = agreement([first[at] for at in places], [second[at] for at in places])
    return PairNumbers(
        cells=found.cells,
        same_share=found.same_share,
        kappa=found.kappa,
        kappa_cells=found.kappa_cells,
    )


def pairs_of(
    cells: ModelCells, bodies: dict[uuid.UUID, CountBody], inside: set[int] | None
) -> list[CountPair]:
    counting = {user: body for user, body in bodies.items() if body.not_countable is None}
    states = {user: states_after_edits(cells, body) for user, body in counting.items()}
    places = sorted(range(len(cells.numbers)) if inside is None else inside)
    unsure = doubtful_places(cells, list(counting.values()))
    doubtful = [at for at in places if at in unsure]
    return [
        CountPair(
            first_user_id=first,
            second_user_id=second,
            all=compared(states[first], states[second], places),
            doubtful=compared(states[first], states[second], doubtful),
        )
        for first, second in combinations(counting, 2)
    ]


async def person_counted(
    connection: AsyncConnection,
    cells: ModelCells | None,
    seat: CountSeat,
    user: uuid.UUID,
    body: CountBody,
) -> PersonCounted:
    if cells is None or body.not_countable is not None:
        return PersonCounted(
            user_id=user,
            positive=0,
            negative=0,
            undefined=0,
            left_out=0,
            positive_share=None,
            share_low=None,
            share_high=None,
            not_countable=body.not_countable,
        )
    placed = await asyncio.to_thread(placed_cells, cells, body)
    told = await whole_numbers(connection, seat.task.slide_id, placed, body, seat.inside)
    return PersonCounted(
        user_id=user,
        positive=told.positive,
        negative=told.negative,
        undefined=told.undefined,
        left_out=told.left_out,
        positive_share=told.positive_share,
        share_low=told.share_low,
        share_high=told.share_high,
        not_countable=None,
    )


async def first_counts(connection: AsyncConnection, seat: CountSeat) -> dict[uuid.UUID, CountBody]:
    bodies: dict[uuid.UUID, CountBody] = {}
    for user in seat.people:
        row = await count_row(connection, seat, user)
        if row is not None and row.first_submitted is not None:
            bodies[user] = body_from(row.first_submitted)
    return bodies


async def agreement_from(
    connection: AsyncConnection,
    results: ResultStore,
    seat: CountSeat,
    bodies: dict[uuid.UUID, CountBody],
) -> CountAgreement:
    countable = any(body.not_countable is None for body in bodies.values())
    cells = await model_cells_of(results, seat.result_set) if countable else None
    people = [
        await person_counted(connection, cells, seat, user, body) for user, body in bodies.items()
    ]
    inside = (
        None
        if cells is None or seat.inside is None
        else await places_inside(connection, seat.task.slide_id, seat.inside, cells.xs, cells.ys)
    )
    shares = [item.positive_share for item in people if item.positive_share is not None]
    return CountAgreement(
        people=people,
        mean_share=sum(shares) / len(shares) if shares else None,
        lowest_share=min(shares, default=None),
        highest_share=max(shares, default=None),
        pairs=[] if cells is None else await asyncio.to_thread(pairs_of, cells, bodies, inside),
    )


@router.get("/agreement", operation_id="getCountAgreement", **READS)
async def get_count_agreement(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> CountAgreement:
    seat = await seat_of(connection, principal, task_id, slide_id)
    if not seat.own:
        raise CountIsSharedError
    if seat.waiting:
        raise CountsStillOpenError
    await require_counts_shown(connection, principal, slide_id)
    return await agreement_from(connection, results, seat, await first_counts(connection, seat))
