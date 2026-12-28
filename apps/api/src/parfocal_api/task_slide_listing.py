import uuid
from collections.abc import Sequence
from typing import Any

from pydantic import BaseModel
from sqlalchemy import ColumnElement, Select, func, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.blinding import reviewer_sight_in
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.project_access import adjudicated_slides
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import (
    TaskKind,
    adjudications,
    review_assignments,
    review_decisions,
    review_task_slides,
)


class TaskSlide(BaseModel):
    slide_id: uuid.UUID
    result_set_id: uuid.UUID | None
    run_set_ids: list[uuid.UUID] = []
    reviewer_ids: list[uuid.UUID]
    decision_count: int = 0


def own_assignments(principal: Principal) -> ColumnElement[bool]:
    user_id = principal.user_id if isinstance(principal, MemberPrincipal) else None
    return (review_assignments.c.user_id == user_id) & review_assignments.c.released_at.is_(None)


async def task_slides_of(
    connection: AsyncConnection, principal: Principal, row: Any, whole: bool
) -> list[TaskSlide]:
    return (await slides_of_tasks(connection, principal, row.project_id, [row], whole))[row.id]


def readable_slides(
    principal: Principal, task_ids: Sequence[uuid.UUID], whole: bool
) -> Select[Any]:
    statement = select(review_task_slides).where(review_task_slides.c.task_id.in_(task_ids))
    if whole:
        return statement
    place = tuple_(review_task_slides.c.slide_id, review_task_slides.c.task_id)
    named = [
        place.in_(
            select(review_assignments.c.slide_id, review_assignments.c.task_id).where(
                review_assignments.c.task_id.in_(task_ids), own_assignments(principal)
            )
        )
    ]
    if isinstance(principal, MemberPrincipal):
        judged = adjudicated_slides(principal).add_columns(adjudications.c.task_id)
        named.append(place.in_(judged.where(adjudications.c.task_id.in_(task_ids))))
    return statement.where(or_(*named))


async def first_slides_of(
    connection: AsyncConnection, principal: Principal, task_ids: Sequence[uuid.UUID], whole: bool
) -> dict[uuid.UUID, Any]:
    rows = await connection.execute(
        readable_slides(principal, task_ids, whole)
        .distinct(review_task_slides.c.task_id)
        .order_by(review_task_slides.c.task_id, review_task_slides.c.position)
    )
    return {row.task_id: row for row in rows}


async def slides_of_tasks(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    tasks: Sequence[Any],
    whole: bool,
) -> dict[uuid.UUID, list[TaskSlide]]:
    task_ids = [task.id for task in tasks]
    statement = readable_slides(principal, task_ids, whole)
    sighted = {task.id for task in tasks if not whole and task.kind != TaskKind.COUNT}
    async with shared_reads(connection) as reads:
        shared = reads.connection
        listed = reads.start(
            shared.execute(
                statement.order_by(review_task_slides.c.task_id, review_task_slides.c.position)
            )
        )
        assigned = reads.start(
            shared.execute(
                select(
                    review_assignments.c.task_id,
                    review_assignments.c.slide_id,
                    review_assignments.c.user_id,
                )
                .where(
                    review_assignments.c.task_id.in_(task_ids),
                    review_assignments.c.released_at.is_(None),
                )
                .order_by(review_assignments.c.assigned_at, review_assignments.c.user_id)
            )
        )
        counted = reads.start(
            shared.execute(
                select(
                    review_decisions.c.task_id,
                    review_decisions.c.slide_id,
                    review_decisions.c.user_id,
                    func.count(),
                )
                .where(review_decisions.c.task_id.in_(task_ids))
                .group_by(
                    review_decisions.c.task_id,
                    review_decisions.c.slide_id,
                    review_decisions.c.user_id,
                )
            )
        )
        sight = (
            reads.start(reviewer_sight_in(shared, principal, project_id, list(sighted)))
            if sighted
            else None
        )
    reviewers: dict[tuple[uuid.UUID, uuid.UUID], list[uuid.UUID]] = {}
    for task_id, slide_id, user_id in assigned.result():
        reviewers.setdefault((task_id, slide_id), []).append(user_id)
    decided: dict[tuple[uuid.UUID, uuid.UUID], dict[uuid.UUID, int]] = {}
    for task_id, slide_id, user_id, total in counted.result():
        decided.setdefault((task_id, slide_id), {})[user_id] = int(total)
    found: dict[uuid.UUID, list[TaskSlide]] = {task_id: [] for task_id in task_ids}
    for slide in listed.result():
        shown = reviewers.get((slide.task_id, slide.slide_id), [])
        if sight is not None and slide.task_id in sighted:
            sees = sight.result()
            shown = [user for user in shown if sees(slide.task_id, slide.slide_id, user)]
        found[slide.task_id].append(
            TaskSlide(
                slide_id=slide.slide_id,
                result_set_id=slide.result_set_id,
                run_set_ids=list(slide.run_set_ids),
                reviewer_ids=shown,
                decision_count=sum(
                    total
                    for user, total in decided.get((slide.task_id, slide.slide_id), {}).items()
                    if whole or user in shown
                ),
            )
        )
    return found
