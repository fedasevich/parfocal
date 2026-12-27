import uuid
from collections.abc import Collection
from typing import Any

from sqlalchemy import Select, select, union, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.tables import (
    review_assignments,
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
