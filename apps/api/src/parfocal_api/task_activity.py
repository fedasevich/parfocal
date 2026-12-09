import json
import uuid
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Any, cast

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditTarget
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.disagreements import open_count, queue_of
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.review_tasks import readable_task
from parfocal_api.tables import (
    TaskKind,
    audit_events,
    audit_people,
    review_assignments,
    review_decisions,
    task_nudges,
    thread_messages,
    threads,
    users,
)
from parfocal_api.task_last_change import EDIT_ACTIONS, last_changes
from parfocal_api.task_slide_listing import own_assignments

PAGE_LINES = 10
MAX_PAGE_LINES = 50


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
    slide_id: uuid.UUID | None = None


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
    next_before: datetime | None


router = APIRouter(prefix="/api/review-tasks/{task_id}", tags=["review-tasks"])


SHARED_KINDS = {ActivityKind.CREATED, ActivityKind.EDITED, ActivityKind.SIGNED_OFF}


def own_or_shared(event: ActivityEvent, principal: Principal) -> bool:
    mine = principal.user_id if isinstance(principal, MemberPrincipal) else None
    return event.kind in SHARED_KINDS or (mine is not None and event.user_id == mine)


def edit_detail(details: str) -> str | None:
    changed: object = json.loads(details).get("fields")
    if isinstance(changed, list) and changed:
        return ", ".join(str(item) for item in cast(list[object], changed))
    return None


async def events_of(
    connection: AsyncConnection, row: Any, before: datetime | None
) -> list[ActivityEvent]:
    def older(column: Any) -> list[Any]:
        return [] if before is None else [column < before]

    events: list[ActivityEvent] = []
    if before is None or row.created_at < before:
        events.append(
            ActivityEvent(
                kind=ActivityKind.CREATED, at=row.created_at, user_id=row.created_by_user_id
            )
        )
    assigned_at = func.min(review_assignments.c.assigned_at)
    for user_id, moment in await connection.execute(
        select(review_assignments.c.user_id, assigned_at)
        .where(review_assignments.c.task_id == row.id)
        .group_by(review_assignments.c.user_id)
        .having(*older(assigned_at))
    ):
        events.append(ActivityEvent(kind=ActivityKind.ASSIGNED, at=moment, user_id=user_id))
    for user_id, moment in await connection.execute(
        select(review_assignments.c.user_id, review_assignments.c.submitted_at).where(
            review_assignments.c.task_id == row.id,
            review_assignments.c.submitted_at.is_not(None),
            *older(review_assignments.c.submitted_at),
        )
    ):
        events.append(ActivityEvent(kind=ActivityKind.SUBMITTED, at=moment, user_id=user_id))
    for user_id, moment in await connection.execute(
        select(review_decisions.c.user_id, review_decisions.c.updated_at).where(
            review_decisions.c.task_id == row.id, *older(review_decisions.c.updated_at)
        )
    ):
        events.append(ActivityEvent(kind=ActivityKind.DECIDED, at=moment, user_id=user_id))
    for user_id, moment in await connection.execute(
        select(task_nudges.c.user_id, task_nudges.c.sent_at).where(
            task_nudges.c.task_id == row.id, *older(task_nudges.c.sent_at)
        )
    ):
        events.append(ActivityEvent(kind=ActivityKind.NUDGED, at=moment, user_id=user_id))
    for user_id, moment, slide_id in await connection.execute(
        select(thread_messages.c.user_id, thread_messages.c.created_at, threads.c.slide_id)
        .join(threads, threads.c.id == thread_messages.c.thread_id)
        .where(threads.c.task_id == row.id, *older(thread_messages.c.created_at))
    ):
        events.append(
            ActivityEvent(
                kind=ActivityKind.COMMENTED, at=moment, user_id=user_id, slide_id=slide_id
            )
        )
    for moment, actor_id, details in await connection.execute(
        select(
            audit_events.c.occurred_at,
            users.c.id,
            audit_events.c.details,
        )
        .outerjoin(audit_people, audit_people.c.id == audit_events.c.actor_id)
        .outerjoin(users, users.c.subject == audit_people.c.subject)
        .where(
            audit_events.c.target_type == AuditTarget.REVIEW_TASK,
            audit_events.c.target_id == row.id,
            audit_events.c.action.in_(EDIT_ACTIONS),
            *older(audit_events.c.occurred_at),
        )
    ):
        events.append(
            ActivityEvent(
                kind=ActivityKind.EDITED,
                at=moment,
                user_id=actor_id,
                detail=edit_detail(details),
            )
        )
    if row.signed_off_at is not None and (before is None or row.signed_off_at < before):
        events.append(
            ActivityEvent(
                kind=ActivityKind.SIGNED_OFF,
                at=row.signed_off_at,
                user_id=row.signed_off_by_user_id,
            )
        )
    return events


def page_of(events: list[ActivityEvent], limit: int) -> tuple[list[ActivityEvent], datetime | None]:
    events.sort(key=lambda event: event.at, reverse=True)
    if len(events) <= limit:
        return events, None
    cut = limit
    while cut < len(events) and events[cut].at == events[cut - 1].at:
        cut += 1
    if cut >= len(events):
        return events, None
    return events[:cut], events[cut - 1].at


@router.get("/activity", operation_id="getReviewTaskActivity", **require(Permission.SEE_SLIDES))
async def get_review_task_activity(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    before: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_LINES)] = PAGE_LINES,
) -> TaskActivity:
    row, whole = await readable_task(connection, principal, task_id)
    events = await events_of(connection, row, before)
    if not whole:
        events = [event for event in events if own_or_shared(event, principal)]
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
                review_assignments.c.task_id == task_id,
                review_assignments.c.released_at.is_(None),
                *([] if whole else [own_assignments(principal)]),
            )
            .group_by(review_assignments.c.user_id)
            .order_by(review_assignments.c.user_id)
        )
    ]
    shown, next_before = page_of(events, limit)
    last = (await last_changes(connection, [task_id])).get(task_id, row.created_at)
    disagreements = (
        open_count(await queue_of(connection, task_id))
        if whole and row.kind == TaskKind.REVIEW
        else 0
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
        events=shown,
        next_before=next_before,
    )
