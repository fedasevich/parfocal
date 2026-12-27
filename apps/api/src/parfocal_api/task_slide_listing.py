import uuid
from typing import Any

from pydantic import BaseModel
from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.blinding import sees_reviewer
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.project_access import adjudicated_slides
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
    statement = select(review_task_slides).where(review_task_slides.c.task_id == row.id)
    if not whole:
        seen = select(review_assignments.c.slide_id).where(
            review_assignments.c.task_id == row.id, own_assignments(principal)
        )
        if isinstance(principal, MemberPrincipal):
            judged = adjudicated_slides(principal).where(adjudications.c.task_id == row.id)
            statement = statement.where(
                or_(
                    review_task_slides.c.slide_id.in_(seen),
                    review_task_slides.c.slide_id.in_(judged),
                )
            )
        else:
            statement = statement.where(review_task_slides.c.slide_id.in_(seen))
    slide_rows = (await connection.execute(statement.order_by(review_task_slides.c.position))).all()
    reviewers: dict[uuid.UUID, list[uuid.UUID]] = {}
    for slide_id, user_id in await connection.execute(
        select(review_assignments.c.slide_id, review_assignments.c.user_id)
        .where(review_assignments.c.task_id == row.id, review_assignments.c.released_at.is_(None))
        .order_by(review_assignments.c.assigned_at, review_assignments.c.user_id)
    ):
        reviewers.setdefault(slide_id, []).append(user_id)
    decided: dict[uuid.UUID, dict[uuid.UUID, int]] = {}
    for slide_id, user_id, total in await connection.execute(
        select(review_decisions.c.slide_id, review_decisions.c.user_id, func.count())
        .where(review_decisions.c.task_id == row.id)
        .group_by(review_decisions.c.slide_id, review_decisions.c.user_id)
    ):
        decided.setdefault(slide_id, {})[user_id] = int(total)
    shown: dict[uuid.UUID, list[uuid.UUID]] = {}
    for slide in slide_rows:
        ids = reviewers.get(slide.slide_id, [])
        if not whole:
            ids = [
                user
                for user in ids
                if row.kind == TaskKind.COUNT
                or await sees_reviewer(
                    connection, principal, row.project_id, row.id, slide.slide_id, user
                )
            ]
        shown[slide.slide_id] = ids
    return [
        TaskSlide(
            slide_id=slide.slide_id,
            result_set_id=slide.result_set_id,
            run_set_ids=list(slide.run_set_ids),
            reviewer_ids=shown[slide.slide_id],
            decision_count=sum(
                total
                for user, total in decided.get(slide.slide_id, {}).items()
                if whole or user in shown[slide.slide_id]
            ),
        )
        for slide in slide_rows
    ]
