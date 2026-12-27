import uuid
from collections.abc import Collection
from typing import Any

from sqlalchemy import Select, Subquery, func, select, union, union_all, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.tables import (
    review_assignments,
    review_decisions,
    stain_count_revisions,
    stain_counts,
    stain_edits,
    stain_marks,
)


def counting_work(task_ids: Collection[uuid.UUID]) -> Select[Any, Any, Any]:
    parts = [
        select(
            stain_counts.c.task_id.label("task_id"),
            stain_counts.c.slide_id.label("slide_id"),
            person.label("user_id"),
        )
        .join(table, table.c.count_id == stain_counts.c.id)
        .where(stain_counts.c.task_id.in_(task_ids))
        for table, person in (
            (stain_count_revisions, stain_count_revisions.c.changed_by_user_id),
            (stain_marks, stain_marks.c.marked_by_user_id),
            (stain_edits, stain_edits.c.edited_by_user_id),
        )
    ]
    found = union(*parts).subquery("counting_work")
    return select(found.c.task_id, found.c.slide_id, found.c.user_id)


def last_counted(task_ids: Collection[uuid.UUID]) -> Select[Any, Any, Any]:
    parts = [
        select(
            stain_counts.c.task_id.label("task_id"),
            person.label("user_id"),
            func.max(moment).label("at"),
        )
        .join(table, table.c.count_id == stain_counts.c.id)
        .where(stain_counts.c.task_id.in_(task_ids), person.is_not(None))
        .group_by(stain_counts.c.task_id, person)
        for table, person, moment in (
            (
                stain_count_revisions,
                stain_count_revisions.c.changed_by_user_id,
                stain_count_revisions.c.created_at,
            ),
            (stain_marks, stain_marks.c.marked_by_user_id, stain_marks.c.updated_at),
            (stain_edits, stain_edits.c.edited_by_user_id, stain_edits.c.edited_at),
        )
    ]
    found = union_all(*parts).subquery("last_counted")
    return select(found.c.task_id, found.c.user_id, func.max(found.c.at).label("at")).group_by(
        found.c.task_id, found.c.user_id
    )


def last_worked(task_ids: Collection[uuid.UUID]) -> Subquery:
    decided = (
        select(
            review_decisions.c.task_id,
            review_decisions.c.user_id,
            func.max(review_decisions.c.updated_at).label("at"),
        )
        .where(review_decisions.c.task_id.in_(task_ids))
        .group_by(review_decisions.c.task_id, review_decisions.c.user_id)
    )
    return union_all(decided, last_counted(task_ids)).subquery("last_worked")


async def counting_started(
    connection: AsyncConnection, task_id: uuid.UUID, slide_id: uuid.UUID | None = None
) -> bool:
    begun = select(stain_counts.c.id).where(
        stain_counts.c.task_id == task_id,
        *([] if slide_id is None else [stain_counts.c.slide_id == slide_id]),
    )
    return bool(await connection.scalar(select(begun.exists())))


async def follow_shared_counts(connection: AsyncConnection, task_id: uuid.UUID) -> None:
    await connection.execute(
        update(review_assignments)
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.task_id == stain_counts.c.task_id,
            review_assignments.c.slide_id == stain_counts.c.slide_id,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.submitted_at.is_(None),
            stain_counts.c.owner_user_id.is_(None),
            stain_counts.c.locked_at.is_not(None),
        )
        .values(submitted_at=stain_counts.c.locked_at)
    )
