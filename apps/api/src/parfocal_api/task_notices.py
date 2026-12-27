import uuid
from collections import Counter
from collections.abc import Iterable
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.notification_catalogue import TargetKind
from parfocal_api.notifications import notify
from parfocal_api.tables import (
    NotificationKind,
    notifications,
    review_assignments,
    review_tasks,
)

ALL_SUBMITTED = "Everyone has submitted their count"


def iso(day: date | None) -> str | None:
    return day.isoformat() if day is not None else None


async def told(
    connection: AsyncConnection,
    row: Any,
    people: Iterable[uuid.UUID],
    kind: NotificationKind,
    payload: dict[str, Any],
) -> None:
    await notify(
        connection,
        row.tenant_id,
        people,
        kind,
        TargetKind.TASK,
        row.id,
        {"task_name": row.name, "task_kind": row.kind} | payload,
    )


async def tell_due_changed(connection: AsyncConnection, row: Any, due_on: date | None) -> None:
    people = await connection.scalars(
        select(review_assignments.c.user_id)
        .distinct()
        .where(
            review_assignments.c.task_id == row.id,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.submitted_at.is_(None),
        )
    )
    await told(
        connection, row, people.all(), NotificationKind.TASK_DUE_CHANGED, {"due_on": iso(due_on)}
    )


async def tell_assigned(
    connection: AsyncConnection, row: Any, assignees: Iterable[uuid.UUID], due_on: date | None
) -> None:
    for person, slide_count in Counter(assignees).items():
        await told(
            connection,
            row,
            [person],
            NotificationKind.TASK_ASSIGNED,
            {"slides": slide_count, "due_on": iso(due_on)},
        )


async def tell_all_submitted(
    connection: AsyncConnection, task_id: uuid.UUID, last: uuid.UUID | None
) -> None:
    waiting = select(review_assignments.c.task_id).where(
        review_assignments.c.task_id == task_id,
        review_assignments.c.released_at.is_(None),
        review_assignments.c.submitted_at.is_(None),
    )
    already = select(notifications.c.id).where(
        notifications.c.task_id == task_id,
        notifications.c.kind == NotificationKind.COUNTS_SUBMITTED,
    )
    row = (
        await connection.execute(
            select(review_tasks).where(
                review_tasks.c.id == task_id, ~waiting.exists(), ~already.exists()
            )
        )
    ).one_or_none()
    if row is None or row.created_by_user_id is None or row.created_by_user_id == last:
        return
    await told(
        connection,
        row,
        [row.created_by_user_id],
        NotificationKind.COUNTS_SUBMITTED,
        {"title": ALL_SUBMITTED},
    )
