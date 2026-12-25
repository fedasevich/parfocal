import uuid
from typing import Any

from sqlalchemy import delete, func, null, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotations import InvalidShapeError
from parfocal_api.audit import AuditAction
from parfocal_api.disagreements import (
    UNDECIDED,
    NotReviewerOutlineError,
    OutlineDraft,
    QueuedObject,
    audit,
    decider,
    same_object,
    store,
)
from parfocal_api.outlines_in_force import task_facts
from parfocal_api.principals import Principal
from parfocal_api.regroupings import ai_region
from parfocal_api.reviewed_layer import KINDS, outline
from parfocal_api.tables import disagreement_decisions, review_edits
from parfocal_api.task_kinds import TaskSignedOffError
from parfocal_common.object_ids import ObjectId

AREAS = frozenset({"Polygon", "MultiPolygon"})

UNSETTLED = {
    "outline": None,
    "outline_parts": null(),
    "outline_from_user_id": None,
    "outline_by_user_id": None,
    "outline_at": None,
}


async def picked_outline(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    item: QueuedObject,
    found: ObjectId,
    draft: OutlineDraft,
) -> tuple[Any, list[dict[str, Any]] | None]:
    if draft.geometry is not None:
        if draft.geometry.type not in AREAS:
            raise InvalidShapeError("A settled outline is an area")
        return await outline(connection, KINDS[found.letter], draft.geometry), None
    if draft.ai:
        return ai_region(task_id, item.slide_id, item.number), None
    if draft.from_user_id not in {drawn.user_id for drawn in item.outlines}:
        raise NotReviewerOutlineError
    facts = await task_facts(connection, task_id, {}, item.slide_id, item.kind)
    drawing = next(
        redraw
        for redraw in facts[item.slide_id].redraws[(item.kind, item.number)]
        if redraw.user_id == draft.from_user_id
    )
    splits = [part.split for part in drawing.parts] or [""]
    shape = review_edits.c.geometry
    outline_of_picked = (
        select(func.ST_Union(shape) if drawing.parts else shape)
        .where(
            review_edits.c.task_id == task_id,
            review_edits.c.slide_id == item.slide_id,
            review_edits.c.kind == item.kind,
            review_edits.c.number == item.number,
            review_edits.c.user_id == draft.from_user_id,
            review_edits.c.split.in_(splits),
        )
        .scalar_subquery()
    )
    return outline_of_picked, [part.stored() for part in drawing.parts] or None


async def settle_outline(
    connection: AsyncConnection,
    principal: Principal,
    task: Any,
    item: QueuedObject,
    found: ObjectId,
    draft: OutlineDraft,
    details: dict[str, Any],
) -> None:
    if task.signed_off_at is not None:
        raise TaskSignedOffError
    if draft.ai and not item.regrouped:
        raise NotReviewerOutlineError
    shape, parts = await picked_outline(connection, task.id, item, found, draft)
    values = {
        "outline": shape,
        "outline_parts": null() if parts is None else parts,
        "outline_from_user_id": draft.from_user_id,
        "outline_by_user_id": decider(principal),
        "outline_at": func.now(),
    }
    await store(connection, task, item.slide_id, found, UNDECIDED | values, values, touch=False)
    await audit(
        connection,
        principal,
        AuditAction.REVIEW_OUTLINE_SETTLED,
        task,
        item.slide_id,
        found,
        {"picked": draft.from_user_id is not None, **details},
    )


async def clear_outline(
    connection: AsyncConnection,
    principal: Principal,
    task: Any,
    item: QueuedObject,
    found: ObjectId,
    details: dict[str, Any],
) -> None:
    if task.signed_off_at is not None:
        raise TaskSignedOffError
    if item.settled is None:
        return
    where = same_object(task.id, item.slide_id, item.kind, item.number)
    await connection.execute(
        delete(disagreement_decisions).where(
            *where,
            disagreement_decisions.c.value.is_(None),
            disagreement_decisions.c.left_open.is_(False),
            disagreement_decisions.c.edits_settled_at.is_(None),
        )
    )
    await connection.execute(update(disagreement_decisions).where(*where).values(**UNSETTLED))
    await audit(
        connection,
        principal,
        AuditAction.REVIEW_OUTLINE_CLEARED,
        task,
        item.slide_id,
        found,
        details,
    )
