import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel
from sqlalchemy import case, exists, func, select
from sqlalchemy.dialects.postgresql import aggregate_order_by

from parfocal_api.principals import MemberPrincipal
from parfocal_api.project_access import READERS
from parfocal_api.review_tasks import code_of as task_code
from parfocal_api.slide_counts import finished
from parfocal_api.tables import (
    DecisionValue,
    project_members,
    review_assignments,
    review_decisions,
    review_tasks,
)


class ReviewDecisions(BaseModel):
    agree: int
    disagree: int
    unsure: int


class FinishedReview(BaseModel):
    task_code: str
    task_name: str
    user_id: uuid.UUID
    submitted_at: datetime
    decisions: ReviewDecisions | None


def reads_project(principal: MemberPrincipal, project_column: Any) -> Any:
    reader = project_members.alias("reader")
    return exists().where(
        reader.c.project_id == project_column,
        reader.c.user_id == principal.user_id,
        reader.c.role.in_(READERS),
    )


def decisions_of(submitted: Any) -> Any:
    counts = [
        item
        for value in DecisionValue
        for item in (
            value.value,
            func.count().filter(review_decisions.c.value == value),
        )
    ]
    return (
        select(func.jsonb_build_object(*counts))
        .where(
            review_decisions.c.task_id == submitted.c.task_id,
            review_decisions.c.slide_id == submitted.c.slide_id,
            review_decisions.c.user_id == submitted.c.user_id,
        )
        .correlate_except(review_decisions)
        .scalar_subquery()
    )


def finished_reviews(principal: MemberPrincipal, slide_column: Any) -> Any:
    submitted = review_assignments.alias("submitted")
    task = review_tasks.alias("finished_task")
    review = func.jsonb_build_object(
        "number",
        task.c.number,
        "task_name",
        task.c.name,
        "user_id",
        submitted.c.user_id,
        "submitted_at",
        submitted.c.submitted_at,
        "decisions",
        case((reads_project(principal, task.c.project_id), decisions_of(submitted))),
    )
    return (
        select(
            func.jsonb_agg(
                aggregate_order_by(
                    review, task.c.number, submitted.c.submitted_at, submitted.c.user_id
                )
            )
        )
        .select_from(submitted.join(task, task.c.id == submitted.c.task_id))
        .where(submitted.c.slide_id == slide_column, finished(submitted))
        .correlate_except(submitted, task)
        .scalar_subquery()
    )


def reviews_from(found: list[Any] | None) -> list[FinishedReview]:
    return [
        FinishedReview.model_validate(review | {"task_code": task_code(review["number"])})
        for review in found or []
    ]
