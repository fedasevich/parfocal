import uuid
from collections.abc import Collection
from typing import Any

from sqlalchemy import ColumnElement, Table, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.tables import annotations, review_assignments, review_tasks


def still_reading(
    task_id: ColumnElement[Any], slide_id: ColumnElement[Any], user_id: ColumnElement[Any]
) -> ColumnElement[bool]:
    handed_over = review_assignments.alias("handed_over")
    return ~(
        select(handed_over.c.user_id)
        .where(
            handed_over.c.task_id == task_id,
            handed_over.c.slide_id == slide_id,
            handed_over.c.user_id == user_id,
            handed_over.c.released_at.is_not(None),
        )
        .exists()
    )


def answers_in_force(table: Table) -> ColumnElement[bool]:
    return still_reading(table.c.task_id, table.c.slide_id, table.c.user_id)


def drawn_in_force() -> ColumnElement[bool]:
    return still_reading(
        annotations.c.task_id, annotations.c.slide_id, annotations.c.created_by_user_id
    )


async def hold_task(connection: AsyncConnection, task_id: uuid.UUID) -> None:
    await connection.execute(
        select(review_tasks.c.id).where(review_tasks.c.id == task_id).with_for_update(read=True)
    )


async def claim_tasks(connection: AsyncConnection, task_ids: Collection[uuid.UUID]) -> None:
    await connection.execute(
        select(review_tasks.c.id)
        .where(review_tasks.c.id.in_(task_ids))
        .order_by(review_tasks.c.id)
        .with_for_update(key_share=True)
    )


async def claim_task(connection: AsyncConnection, task_id: uuid.UUID) -> None:
    await claim_tasks(connection, [task_id])


async def assignment_held(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    user_id: uuid.UUID | None,
    *,
    changing: bool = False,
) -> Any | None:
    chosen = select(review_assignments.c.submitted_at).where(
        review_assignments.c.task_id == task_id,
        review_assignments.c.slide_id == slide_id,
        review_assignments.c.user_id == user_id,
        review_assignments.c.released_at.is_(None),
    )
    held = chosen.with_for_update(key_share=True) if changing else chosen.with_for_update(read=True)
    return (await connection.execute(held)).one_or_none()
