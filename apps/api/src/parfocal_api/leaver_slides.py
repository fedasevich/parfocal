import uuid
from collections.abc import Sequence

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.review_locks import claim_tasks
from parfocal_api.tables import review_assignments, review_task_slides, review_tasks


async def release_slides(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    user_id: uuid.UUID,
    slide_ids: Sequence[uuid.UUID],
) -> None:
    if not slide_ids:
        return
    await connection.execute(
        update(review_assignments)
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.user_id == user_id,
            review_assignments.c.slide_id.in_(list(slide_ids)),
            review_assignments.c.released_at.is_(None),
        )
        .values(released_at=func.now())
    )


async def release_open_assignments(
    connection: AsyncConnection, project_id: uuid.UUID, user_id: uuid.UUID
) -> int:
    open_tasks = select(review_tasks.c.id).where(
        review_tasks.c.project_id == project_id,
        review_tasks.c.archived_at.is_(None),
        review_tasks.c.signed_off_at.is_(None),
        review_tasks.c.withdrawn_at.is_(None),
    )
    assigned = review_assignments.c.task_id.in_(open_tasks)
    mine = review_assignments.c.user_id == user_id
    await claim_tasks(
        connection,
        list(
            await connection.scalars(
                select(review_assignments.c.task_id).where(assigned, mine).distinct()
            )
        ),
    )
    released = await connection.execute(
        update(review_assignments)
        .where(
            assigned,
            mine,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.submitted_at.is_(None),
        )
        .values(released_at=func.now())
    )
    return released.rowcount


async def slides_without_reviewer(
    connection: AsyncConnection, task_id: uuid.UUID
) -> list[uuid.UUID]:
    covered = (
        select(review_assignments.c.slide_id)
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.slide_id == review_task_slides.c.slide_id,
            review_assignments.c.released_at.is_(None),
        )
        .exists()
    )
    return list(
        await connection.scalars(
            select(review_task_slides.c.slide_id)
            .where(review_task_slides.c.task_id == task_id, ~covered)
            .order_by(review_task_slides.c.position)
        )
    )
