import json
import uuid
from collections.abc import Sequence
from typing import Any

from fastapi import APIRouter
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotations import InvalidShapeError, author_of, check_shapes
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.count_bodies import EditBody, brown_of, edit_body, edits_of, places_inside
from parfocal_api.count_seats import (
    CountSeat,
    count_row,
    held_count,
    require_measured,
    seat_of,
    seat_to_change,
    whose_count,
)
from parfocal_api.problems import ConflictError, NotFoundError
from parfocal_api.review_order import Results
from parfocal_api.stain_counts import check_cells
from parfocal_api.stain_rules import StainRules
from parfocal_api.tables import slides, stain_edits
from parfocal_api.task_count_models import CountEdit, CountEditChange, CountEditDraft, EditedState
from parfocal_api.task_counts import READS, WRITES, Whose

router = APIRouter(
    prefix="/api/review-tasks/{task_id}/slides/{slide_id}/count", tags=["review-tasks"]
)

MAX_EDITS = 1_000
MAX_SPAN = 2_000


class CellAlreadyEditedError(ConflictError):
    code = "cell-already-edited"
    title = "One of these cells is already merged or reshaped"


class TooManyEditsError(ConflictError):
    code = "too-many-count-edits"
    title = f"A count holds at most {MAX_EDITS} added, merged and reshaped cells"


async def edits_told(
    connection: AsyncConnection, seat: CountSeat, edits: Sequence[EditBody], rules: StainRules
) -> list[CountEdit]:
    centres = [edit.centre for edit in edits]
    within = (
        set(range(len(edits)))
        if seat.inside is None
        else await places_inside(
            connection,
            seat.task.slide_id,
            seat.inside,
            [x for x, _ in centres],
            [y for _, y in centres],
        )
    )
    return [
        CountEdit.model_validate(
            {
                "id": edit.id,
                "kind": edit.kind,
                "outline": edit.outline,
                "hides": edit.hides,
                "state": edit.state.value,
                "darkness": brown_of(edit.density, rules),
                "inside": at in within,
                "by": edit.by,
                "at": edit.at,
            }
        )
        for at, edit in enumerate(edits)
    ]


async def check_outline(
    connection: AsyncConnection, slide_id: uuid.UUID, outline: Sequence[float]
) -> None:
    xs, ys = outline[0::2], outline[1::2]
    if max(xs) - min(xs) > MAX_SPAN or max(ys) - min(ys) > MAX_SPAN:
        raise InvalidShapeError(f"A cell is at most {MAX_SPAN} pixels wide and high")
    size = (
        await connection.execute(
            select(slides.c.width, slides.c.height).where(slides.c.id == slide_id)
        )
    ).one()
    if (size.width and max(xs) > size.width) or (size.height and max(ys) > size.height):
        raise InvalidShapeError("The outline leaves the slide")
    ring = [[x, y] for x, y in zip(xs, ys, strict=True)]
    shape = json.dumps({"type": "Polygon", "coordinates": [[*ring, ring[0]]]})
    await check_shapes(connection, [shape])


async def one_told(connection: AsyncConnection, seat: CountSeat, held: Any, row: Any) -> CountEdit:
    [told] = await edits_told(
        connection, seat, [edit_body(row)], StainRules.model_validate(held.rules)
    )
    return told


@router.get("/edits", operation_id="listCountEdits", **READS)
async def list_count_edits(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> list[CountEdit]:
    seat = await seat_of(connection, principal, task_id, slide_id)
    owner = await whose_count(connection, principal, seat, user_id)
    row = await count_row(connection, seat, owner)
    if row is None:
        return []
    edits = await edits_of(connection, row.id)
    return await edits_told(connection, seat, edits, StainRules.model_validate(row.rules))


@router.post("/edits", operation_id="addCountEdit", status_code=201, **WRITES)
async def add_count_edit(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    draft: CountEditDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> CountEdit:
    seat = await seat_to_change(connection, principal, task_id, slide_id)
    await require_measured(connection, seat)
    await check_outline(connection, slide_id, draft.outline)
    await check_cells(results, seat.result_set, set(draft.hides))
    held = await held_count(connection, seat)
    edits = await edits_of(connection, held.id)
    if len(edits) >= MAX_EDITS:
        raise TooManyEditsError
    if {cell for edit in edits for cell in edit.hides} & set(draft.hides):
        raise CellAlreadyEditedError
    made = (
        await connection.execute(
            insert(stain_edits)
            .values(
                tenant_id=held.tenant_id,
                count_id=held.id,
                kind=draft.kind,
                outline=draft.outline,
                hides=draft.hides,
                state=draft.state,
                edited_by_user_id=author_of(principal),
            )
            .returning(stain_edits)
        )
    ).one()
    return await one_told(connection, seat, held, made)


@router.patch("/edits/{edit_id}", operation_id="changeCountEdit", **WRITES)
async def change_count_edit(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    edit_id: uuid.UUID,
    change: CountEditChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> CountEdit:
    seat = await seat_to_change(connection, principal, task_id, slide_id)
    held = await held_count(connection, seat)
    changed = (
        await connection.execute(
            update(stain_edits)
            .where(stain_edits.c.id == edit_id, stain_edits.c.count_id == held.id)
            .values(
                state=EditedState(change.state),
                edited_by_user_id=author_of(principal),
                edited_at=func.now(),
            )
            .returning(stain_edits)
        )
    ).one_or_none()
    if changed is None:
        raise NotFoundError("Edited cell not found")
    return await one_told(connection, seat, held, changed)


@router.delete("/edits/{edit_id}", operation_id="removeCountEdit", status_code=204, **WRITES)
async def remove_count_edit(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    edit_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> None:
    seat = await seat_to_change(connection, principal, task_id, slide_id)
    held = await held_count(connection, seat)
    gone = await connection.scalar(
        delete(stain_edits)
        .where(stain_edits.c.id == edit_id, stain_edits.c.count_id == held.id)
        .returning(stain_edits.c.id)
    )
    if gone is None:
        raise NotFoundError("Edited cell not found")
