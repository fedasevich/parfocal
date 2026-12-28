import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget
from parfocal_api.count_work import last_counted
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import (
    audit_events,
    review_assignments,
    review_decisions,
    review_task_slides,
    task_nudges,
)

EDIT_ACTIONS = [
    AuditAction.TASK_CHANGED,
    AuditAction.TASK_REVIEWER_ADDED,
    AuditAction.TASK_REASSIGNED,
]


async def list_counts(
    connection: AsyncConnection, task_ids: list[uuid.UUID]
) -> dict[uuid.UUID, tuple[int, int]]:
    async with shared_reads(connection) as reads:
        slides_counted = reads.start(
            reads.connection.execute(
                select(review_task_slides.c.task_id, func.count())
                .where(review_task_slides.c.task_id.in_(task_ids))
                .group_by(review_task_slides.c.task_id)
            )
        )
        people_counted = reads.start(
            reads.connection.execute(
                select(
                    review_assignments.c.task_id,
                    func.count(func.distinct(review_assignments.c.user_id)),
                )
                .where(
                    review_assignments.c.task_id.in_(task_ids),
                    review_assignments.c.released_at.is_(None),
                )
                .group_by(review_assignments.c.task_id)
            )
        )
    slide_counts = dict(slides_counted.result().tuples().all())
    people_counts = dict(people_counted.result().tuples().all())
    return {
        task_id: (slide_counts.get(task_id, 0), people_counts.get(task_id, 0))
        for task_id in task_ids
    }


async def last_changes(
    connection: AsyncConnection, task_ids: list[uuid.UUID]
) -> dict[uuid.UUID, datetime]:
    if not task_ids:
        return {}
    counting = last_counted(task_ids).subquery()
    asked = (
        select(
            review_assignments.c.task_id,
            func.greatest(
                func.max(review_assignments.c.assigned_at),
                func.max(review_assignments.c.submitted_at),
                type_=DateTime(timezone=True),
            ),
        )
        .where(review_assignments.c.task_id.in_(task_ids))
        .group_by(review_assignments.c.task_id),
        select(review_decisions.c.task_id, func.max(review_decisions.c.updated_at))
        .where(review_decisions.c.task_id.in_(task_ids))
        .group_by(review_decisions.c.task_id),
        select(counting.c.task_id, counting.c.at),
        select(task_nudges.c.task_id, func.max(task_nudges.c.sent_at))
        .where(task_nudges.c.task_id.in_(task_ids))
        .group_by(task_nudges.c.task_id),
        select(audit_events.c.target_id, func.max(audit_events.c.occurred_at))
        .where(
            audit_events.c.target_type == AuditTarget.REVIEW_TASK,
            audit_events.c.target_id.in_(task_ids),
            audit_events.c.action.in_(EDIT_ACTIONS),
        )
        .group_by(audit_events.c.target_id),
    )
    async with shared_reads(connection) as reads:
        answers: list[Any] = [
            reads.start(reads.connection.execute(statement)) for statement in asked
        ]
    moments: dict[uuid.UUID, datetime] = {}
    for answer in answers:
        for task_id, moment in answer.result():
            if moment is not None and (task_id not in moments or moment > moments[task_id]):
                moments[task_id] = moment
    return moments
