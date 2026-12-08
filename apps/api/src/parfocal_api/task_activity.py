import json
import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any, cast

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditTarget
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.disagreements import QueueHiddenError, open_count, queue_of
from parfocal_api.permissions import Permission, require
from parfocal_api.review_tasks import readable_task
from parfocal_api.tables import (
    TaskKind,
    audit_events,
    review_assignments,
    review_decisions,
    task_nudges,
    thread_messages,
    threads,
)
from parfocal_api.task_last_change import EDIT_ACTIONS, last_changes

SHOWN_EVENTS = 20
SHOWN_SUBMISSIONS = 10


class ActivityKind(StrEnum):
    CREATED = "created"
    ASSIGNED = "assigned"
    DECIDED = "decided"
    SUBMITTED = "submitted"
    NUDGED = "nudged"
    EDITED = "edited"
    SIGNED_OFF = "signed-off"
    COMMENTED = "commented"


class ActivityEvent(BaseModel):
    kind: ActivityKind
    at: datetime
    user_id: uuid.UUID | None
    detail: str | None = None


class ReviewerActivity(BaseModel):
    user_id: uuid.UUID
    last_decision_at: datetime | None


class TaskActivity(BaseModel):
    task_id: uuid.UUID
    created_at: datetime
    created_by_user_id: uuid.UUID | None
    last_changed_at: datetime
    signed_off_at: datetime | None
    signed_off_by_user_id: uuid.UUID | None
    open_disagreements: int
    reviewers: list[ReviewerActivity]
    events: list[ActivityEvent]


router = APIRouter(prefix="/api/review-tasks/{task_id}", tags=["review-tasks"])


def edit_detail(details: str) -> str | None:
    changed: object = json.loads(details).get("fields")
    if isinstance(changed, list) and changed:
        return ", ".join(str(item) for item in cast(list[object], changed))
    return None


async def events_of(connection: AsyncConnection, row: Any) -> list[ActivityEvent]:
    events = [
        ActivityEvent(kind=ActivityKind.CREATED, at=row.created_at, user_id=row.created_by_user_id)
    ]
    for user_id, moment in await connection.execute(
        select(review_assignments.c.user_id, func.min(review_assignments.c.assigned_at))
        .where(review_assignments.c.task_id == row.id)
        .group_by(review_assignments.c.user_id)
    ):
        events.append(ActivityEvent(kind=ActivityKind.ASSIGNED, at=moment, user_id=user_id))
    for user_id, moment in await connection.execute(
        select(review_assignments.c.user_id, review_assignments.c.submitted_at)
        .where(
            review_assignments.c.task_id == row.id, review_assignments.c.submitted_at.is_not(None)
        )
        .order_by(review_assignments.c.submitted_at.desc())
        .limit(SHOWN_SUBMISSIONS)
    ):
        events.append(ActivityEvent(kind=ActivityKind.SUBMITTED, at=moment, user_id=user_id))
    for user_id, moment in await connection.execute(
        select(task_nudges.c.user_id, task_nudges.c.sent_at)
        .where(task_nudges.c.task_id == row.id)
        .order_by(task_nudges.c.sent_at.desc())
        .limit(SHOWN_SUBMISSIONS)
    ):
        events.append(ActivityEvent(kind=ActivityKind.NUDGED, at=moment, user_id=user_id))
    for user_id, moment in await connection.execute(
        select(thread_messages.c.user_id, thread_messages.c.created_at)
        .join(threads, threads.c.id == thread_messages.c.thread_id)
        .where(threads.c.task_id == row.id)
        .order_by(thread_messages.c.created_at.desc())
        .limit(SHOWN_SUBMISSIONS)
    ):
        events.append(ActivityEvent(kind=ActivityKind.COMMENTED, at=moment, user_id=user_id))
    for moment, details in await connection.execute(
        select(audit_events.c.occurred_at, audit_events.c.details)
        .where(
            audit_events.c.target_type == AuditTarget.REVIEW_TASK,
            audit_events.c.target_id == row.id,
            audit_events.c.action.in_(EDIT_ACTIONS),
        )
        .order_by(audit_events.c.occurred_at.desc())
        .limit(SHOWN_SUBMISSIONS)
    ):
        events.append(
            ActivityEvent(
                kind=ActivityKind.EDITED, at=moment, user_id=None, detail=edit_detail(details)
            )
        )
    if row.signed_off_at is not None:
        events.append(
            ActivityEvent(
                kind=ActivityKind.SIGNED_OFF,
                at=row.signed_off_at,
                user_id=row.signed_off_by_user_id,
            )
        )
    return events


@router.get("/activity", operation_id="getReviewTaskActivity", **require(Permission.SEE_SLIDES))
async def get_review_task_activity(
    task_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> TaskActivity:
    row, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise QueueHiddenError
    events = await events_of(connection, row)
    reviewers = [
        ReviewerActivity(user_id=user_id, last_decision_at=moment)
        for user_id, moment in await connection.execute(
            select(
                review_assignments.c.user_id,
                select(func.max(review_decisions.c.updated_at))
                .where(
                    review_decisions.c.task_id == task_id,
                    review_decisions.c.user_id == review_assignments.c.user_id,
                )
                .scalar_subquery(),
            )
            .where(
                review_assignments.c.task_id == task_id, review_assignments.c.released_at.is_(None)
            )
            .group_by(review_assignments.c.user_id)
            .order_by(review_assignments.c.user_id)
        )
    ]
    events += [
        ActivityEvent(kind=ActivityKind.DECIDED, at=item.last_decision_at, user_id=item.user_id)
        for item in reviewers
        if item.last_decision_at is not None
    ]
    events.sort(key=lambda event: event.at, reverse=True)
    last = (await last_changes(connection, [task_id])).get(task_id, row.created_at)
    disagreements = (
        open_count(await queue_of(connection, task_id)) if row.kind == TaskKind.REVIEW else 0
    )
    return TaskActivity(
        task_id=task_id,
        created_at=row.created_at,
        created_by_user_id=row.created_by_user_id,
        last_changed_at=max(last, row.updated_at),
        signed_off_at=row.signed_off_at,
        signed_off_by_user_id=row.signed_off_by_user_id,
        open_disagreements=disagreements,
        reviewers=reviewers,
        events=events[:SHOWN_EVENTS],
    )
